import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aposFalha, codigoConfere, estaBloqueado, gerarCodigo, tokenLinkValido } from "./areaCliente";
import { jurosDoPeriodo, saldoDevedor, type BaseJuros } from "./baseJuros";
import { hojeISO, mesAtual, somaMeses, statusCobranca } from "./finance";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}
type Db = Awaited<ReturnType<typeof admin>>;

function novoTokenLink() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

// ---------- Credor: gerar, trocar, revogar ----------

const clienteSchema = z.object({ clienteId: z.string().uuid() });

/** Confere pela RLS do próprio credor que o cliente é dele. */
async function exigirClienteDoCredor(ctx: { supabase: any; userId: string }, clienteId: string) {
  const { data } = await ctx.supabase.from("clientes").select("id").eq("id", clienteId).maybeSingle();
  if (!data) throw new Error("Cliente não encontrado.");
}

/** Gera o acesso (ou reativa um revogado) mantendo o mesmo link do cliente. */
export const gerarAcessoCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clienteSchema.parse(d))
  .handler(async ({ data, context }) => {
    await exigirClienteDoCredor(context, data.clienteId);
    const db = await admin();
    const { data: atual } = await db.from("acessos_cliente").select("id, codigo").eq("cliente_id", data.clienteId).maybeSingle();
    if (atual?.codigo) return { ok: true, jaExistia: true };
    if (atual) {
      const { error } = await db.from("acessos_cliente")
        .update({ codigo: gerarCodigo(), revogado_em: null, tentativas_falhas: 0, bloqueado_ate: null })
        .eq("id", atual.id);
      if (error) throw new Error("Não foi possível gerar o acesso.");
    } else {
      const { error } = await db.from("acessos_cliente").insert({
        user_id: context.userId, cliente_id: data.clienteId, link_token: novoTokenLink(), codigo: gerarCodigo(),
      });
      if (error) throw new Error("Não foi possível gerar o acesso.");
    }
    return { ok: true, jaExistia: false };
  });

/** Troca o código: o antigo deixa de valer; link e conta vinculada continuam. */
export const trocarCodigoCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clienteSchema.parse(d))
  .handler(async ({ data, context }) => {
    await exigirClienteDoCredor(context, data.clienteId);
    const db = await admin();
    const { error } = await db.from("acessos_cliente")
      .update({ codigo: gerarCodigo(), revogado_em: null, tentativas_falhas: 0, bloqueado_ate: null })
      .eq("cliente_id", data.clienteId).eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível trocar o código.");
    return { ok: true };
  });

/** Revoga: código e conta vinculada param de dar acesso. Contratos não mudam. */
export const revogarAcessoCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => clienteSchema.parse(d))
  .handler(async ({ data, context }) => {
    await exigirClienteDoCredor(context, data.clienteId);
    const db = await admin();
    const { error } = await db.from("acessos_cliente")
      .update({ codigo: null, cliente_user_id: null, revogado_em: new Date().toISOString() })
      .eq("cliente_id", data.clienteId).eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível revogar.");
    return { ok: true };
  });

// ---------- Cliente: validação ----------

type Acesso = { id: string; user_id: string; cliente_id: string; codigo: string | null; cliente_user_id: string | null; tentativas_falhas: number; bloqueado_ate: string | null };

async function porToken(db: Db, token: string): Promise<Acesso> {
  if (!tokenLinkValido(token)) throw new Error("Link inválido.");
  const { data } = await db.from("acessos_cliente")
    .select("id, user_id, cliente_id, codigo, cliente_user_id, tentativas_falhas, bloqueado_ate")
    .eq("link_token", token).maybeSingle();
  if (!data) throw new Error("Link inválido.");
  return data;
}

/** Valida código com bloqueio após tentativas repetidas. */
async function validarCodigo(db: Db, token: string, codigo: string) {
  const a = await porToken(db, token);
  if (estaBloqueado(a.bloqueado_ate)) throw new Error("Muitas tentativas erradas. Aguarde 15 minutos e tente de novo.");
  if (!a.codigo) throw new Error("Este acesso foi desativado pelo credor. Peça um novo código.");
  if (!codigoConfere(codigo, a.codigo)) {
    await db.from("acessos_cliente").update(aposFalha(a.tentativas_falhas)).eq("id", a.id);
    throw new Error("Código incorreto.");
  }
  if (a.tentativas_falhas) await db.from("acessos_cliente").update({ tentativas_falhas: 0 }).eq("id", a.id);
  return a;
}

const codigoSchema = z.object({ token: z.string(), codigo: z.string().max(40) });

export const areaPorCodigo = createServerFn({ method: "POST" })
  .inputValidator((d) => codigoSchema.parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    return montarArea(db, await validarCodigo(db, data.token, data.codigo));
  });

/** Vincula a conta logada ao cadastro do cliente, só depois do código válido. */
export const vincularContaCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => codigoSchema.parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const a = await validarCodigo(db, data.token, data.codigo);
    if (a.user_id === context.userId) throw new Error("Esta é a sua conta de credor. Use outra conta para o cliente.");
    if (a.cliente_user_id && a.cliente_user_id !== context.userId) throw new Error("Este acesso já está vinculado a outra conta.");
    if (!a.cliente_user_id) {
      const { error } = await db.from("acessos_cliente").update({ cliente_user_id: context.userId }).eq("id", a.id).is("cliente_user_id", null);
      if (error) throw new Error("Não foi possível vincular a conta.");
    }
    return { ok: true };
  });

export const areaPorConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ token: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const a = await porToken(db, data.token);
    if (!a.codigo || a.cliente_user_id !== context.userId) return null;
    return montarArea(db, a);
  });

/** Link da área do cliente vinculada à conta logada (para não cair no painel do credor). */
export const minhaAreaCliente = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = await admin();
    const { data } = await db.from("acessos_cliente").select("link_token")
      .eq("cliente_user_id", context.userId).not("codigo", "is", null).limit(1).maybeSingle();
    if (!data) return null;
    const { count } = await context.supabase.from("clientes").select("id", { count: "exact", head: true });
    return { token: data.link_token, tambemCredor: (count ?? 0) > 0 };
  });

// ---------- Montagem dos dados (somente registros existentes) ----------

async function montarArea(db: Db, a: Acesso) {
  const [{ data: cliente }, { data: credor }, { data: emps }] = await Promise.all([
    db.from("clientes").select("nome").eq("id", a.cliente_id).eq("user_id", a.user_id).maybeSingle(),
    db.from("credor_perfil").select("nome, telefone").eq("user_id", a.user_id).maybeSingle(),
    db.from("emprestimos")
      .select("id, valor_principal, taxa_juros_mensal, data_emprestimo, dia_vencimento, status, data_quitacao, base_juros, amortizacao_habilitada, juros_diario")
      .eq("cliente_id", a.cliente_id).eq("user_id", a.user_id).order("data_emprestimo", { ascending: false }),
  ]);
  const ids = (emps ?? []).map((e) => e.id);
  const vazio = { data: [] as never[] };
  const [cob, pag, partes, forms, docs] = ids.length
    ? await Promise.all([
        db.from("cobrancas_juros").select("id, emprestimo_id, mes_referencia, valor_previsto, data_vencimento, valor_pago, data_pagamento, status").in("emprestimo_id", ids).eq("user_id", a.user_id).order("mes_referencia", { ascending: false }),
        db.from("pagamentos").select("id, emprestimo_id, data_pagamento, valor_total, valor_desconto, estorno_de, created_at").in("emprestimo_id", ids).eq("user_id", a.user_id).order("data_pagamento", { ascending: false }),
        db.from("pagamento_partes").select("pagamento_id, emprestimo_id, tipo, valor, mes_referencia").in("emprestimo_id", ids).eq("user_id", a.user_id),
        db.from("formalizacoes").select("emprestimo_id, pdf_final").in("emprestimo_id", ids).eq("user_id", a.user_id).eq("status", "CONCLUIDO"),
        db.from("documentos").select("emprestimo_id, nome_arquivo, caminho").in("emprestimo_id", ids).eq("user_id", a.user_id),
      ])
    : [vazio, vazio, vazio, vazio, vazio];

  const assinar = async (caminho: string) => (await db.storage.from("documentos").createSignedUrl(caminho, 3600)).data?.signedUrl ?? null;
  const hoje = hojeISO();
  const proximo = somaMeses(mesAtual(), 1);
  const amort = (partes.data ?? []).filter((p) => p.tipo === "principal").map((p) => ({ emprestimo_id: p.emprestimo_id, valor: Number(p.valor), mes_referencia: p.mes_referencia }));

  const contratos = await Promise.all((emps ?? []).map(async (e) => {
    const emp = { ...e, valor_principal: Number(e.valor_principal), taxa_juros_mensal: Number(e.taxa_juros_mensal) };
    const saldo = saldoDevedor(emp, amort);
    const jurosMes = jurosDoPeriodo(emp, amort, proximo);
    const cobrancas = (cob.data ?? []).filter((c) => c.emprestimo_id === e.id).map((c) => {
      const cc = { ...c, valor_previsto: Number(c.valor_previsto), valor_pago: c.valor_pago == null ? null : Number(c.valor_pago), status: c.status as "pendente" };
      return { mes: c.mes_referencia, previsto: cc.valor_previsto, vencimento: c.data_vencimento, pago: cc.valor_pago, dataPagamento: c.data_pagamento, situacao: statusCobranca(cc, hoje) };
    });
    const pagamentos = (pag.data ?? []).filter((p) => p.emprestimo_id === e.id).map((p) => ({
      data: p.data_pagamento, total: Number(p.valor_total), desconto: Number(p.valor_desconto), estorno: !!p.estorno_de,
      partes: (partes.data ?? []).filter((x) => x.pagamento_id === p.id).map((x) => ({ tipo: x.tipo, valor: Number(x.valor) })),
    }));
    const arquivos: { nome: string; url: string }[] = [];
    for (const f of (forms.data ?? []).filter((f) => f.emprestimo_id === e.id && f.pdf_final)) {
      const u = await assinar(f.pdf_final!); if (u) arquivos.push({ nome: "Contrato assinado (formalização digital)", url: u });
    }
    for (const d of (docs.data ?? []).filter((d) => d.emprestimo_id === e.id)) {
      const u = await assinar(d.caminho); if (u) arquivos.push({ nome: d.nome_arquivo, url: u });
    }
    return {
      id: e.id,
      ativo: e.status === "ativo",
      dataEmprestimo: e.data_emprestimo,
      dataQuitacao: e.data_quitacao,
      diaVencimento: e.dia_vencimento,
      taxa: emp.taxa_juros_mensal,
      base: (e.base_juros ?? null) as BaseJuros | null,
      valorOriginal: emp.valor_principal,
      amortizado: Math.round((emp.valor_principal - saldo) * 100) / 100,
      saldo,
      jurosMes,
      jurosDiario: Number(e.juros_diario ?? 0),
      amortizacaoHabilitada: e.status === "ativo" && !!e.amortizacao_habilitada,
      cobrancas,
      pagamentos,
      arquivos,
    };
  }));

  return {
    primeiroNome: (cliente?.nome ?? "").trim().split(/\s+/)[0] ?? "",
    credor: { nome: credor?.nome ?? "Seu credor", telefone: credor?.telefone ?? null },
    contratos,
  };
}

export type AreaCliente = Awaited<ReturnType<typeof montarArea>>;
