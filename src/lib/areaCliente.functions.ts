import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { minimoAmortizacao, aposFalha, codigoConfere, erroComprovante, estaBloqueado, FORMAS_PAGAMENTO, gerarCodigo, MAX_COMPROVANTE_BYTES, TIPOS_COMPROVANTE, tokenLinkValido } from "./areaCliente";
import { jurosDoPeriodo, saldoDevedor, type BaseJuros } from "./baseJuros";
import { statusIndicacao } from "./indicacoes";
import { hojeISO, mesAtual, somaMeses, statusCobranca, valorComAtraso } from "./finance";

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

// ---------- Cliente: envio de comprovante (fica aguardando o credor) ----------

const comprovanteSchema = z.object({
  token: z.string(),
  codigo: z.string().max(40).optional(),
  cobrancaId: z.string().uuid().optional(),
  emprestimoId: z.string().uuid().optional(),
  valorJuros: z.number().min(0).finite(),
  valorAmortizacao: z.number().min(0).finite(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  forma: z.enum(Object.keys(FORMAS_PAGAMENTO) as [keyof typeof FORMAS_PAGAMENTO]),
  arquivo: z.object({ nome: z.string().max(200), tipo: z.string(), base64: z.string().max(Math.ceil(MAX_COMPROVANTE_BYTES * 1.37)) }),
  dadosLidos: z.record(z.string(), z.union([z.string().max(200), z.number().finite()])).optional(),
});
type EntradaComprovante = z.infer<typeof comprovanteSchema>;

async function gravarComprovante(db: Db, a: Acesso, d: EntradaComprovante) {
  const ext = TIPOS_COMPROVANTE[d.arquivo.tipo as keyof typeof TIPOS_COMPROVANTE];
  if (!ext) throw new Error("Envie uma imagem (JPG, PNG, WEBP) ou um PDF.");
  const bytes = Uint8Array.from(atob(d.arquivo.base64), (ch) => ch.charCodeAt(0));
  if (!bytes.length || bytes.length > MAX_COMPROVANTE_BYTES) throw new Error("O arquivo precisa ter até 5 MB.");
  if (d.data > hojeISO()) throw new Error("A data do pagamento não pode ser no futuro.");

  if (!d.cobrancaId) return gravarAvulso(db, a, d, ext, bytes);
  const { data: c } = await db.from("cobrancas_juros").select("id, emprestimo_id, valor_previsto, status, data_pagamento").eq("id", d.cobrancaId).eq("user_id", a.user_id).maybeSingle();
  if (!c) throw new Error("Cobrança não encontrada.");
  const { data: e } = await db.from("emprestimos").select("id, status, renegociado_em, amortizacao_habilitada, data_emprestimo, amortizacao_minimo_tipo, amortizacao_minimo").eq("id", c.emprestimo_id).eq("cliente_id", a.cliente_id).eq("user_id", a.user_id).maybeSingle();
  if (!e) throw new Error("Cobrança não encontrada.");
  if (e.status !== "ativo" || e.renegociado_em) throw new Error("Este contrato não está ativo ou foi substituído por um acordo.");
  if (d.data < e.data_emprestimo) throw new Error("A data é anterior ao empréstimo.");
  if (c.data_pagamento || c.status === "pago" || c.status.startsWith("cancel")) throw new Error("Esta cobrança já está paga.");
  const { data: aguardando } = await db.from("comprovantes_pagamento").select("id").eq("cobranca_id", c.id).eq("status", "aguardando").maybeSingle();
  if (aguardando) throw new Error("Já existe um comprovante desta cobrança aguardando o credor.");
  const { data: partes } = await db.from("pagamento_partes").select("tipo, valor").eq("cobranca_id", c.id);
  const pagos = (partes ?? []).filter((x) => x.tipo === "juros_periodo" || x.tipo === "desconto").reduce((t, x) => t + Number(x.valor), 0);
  const previsto = Number(c.valor_previsto);
  const erro = erroComprovante({
    jurosRestantes: Math.max(0, previsto - pagos), previsto,
    valorJuros: d.valorJuros, valorAmortizacao: d.valorAmortizacao, amortizacaoHabilitada: !!e.amortizacao_habilitada,
    minimoAmortizacao: minimoAmortizacao(e.amortizacao_minimo_tipo, e.amortizacao_minimo, previsto),
  });
  if (erro) throw new Error(erro);

  const caminho = `${a.user_id}/comprovantes/${a.cliente_id}/${crypto.randomUUID()}.${ext}`;
  const up = await db.storage.from("documentos").upload(caminho, bytes, { contentType: d.arquivo.tipo });
  if (up.error) throw new Error("Não foi possível enviar o arquivo.");
  const { error } = await db.from("comprovantes_pagamento").insert({
    user_id: a.user_id, cliente_id: a.cliente_id, emprestimo_id: e.id, cobranca_id: c.id,
    valor_juros: Math.round(d.valorJuros * 100) / 100, valor_amortizacao: Math.round(d.valorAmortizacao * 100) / 100,
    data_pagamento: d.data, forma: d.forma, caminho, nome_arquivo: d.arquivo.nome.slice(0, 200) || `comprovante.${ext}`,
    dados_lidos: d.dadosLidos ?? null,
  });
  if (error) {
    await db.storage.from("documentos").remove([caminho]);
    throw new Error(error.code === "23505" ? "Já existe um comprovante desta cobrança aguardando o credor." : "Não foi possível registrar o comprovante.");
  }
  return montarArea(db, a);
}

/** Amortização independente: só principal, sem cobrança, quando o credor liberou esse modo. */
async function gravarAvulso(db: Db, a: Acesso, d: EntradaComprovante, ext: string, bytes: Uint8Array) {
  if (!d.emprestimoId) throw new Error("Empréstimo não informado.");
  const { data: e } = await db.from("emprestimos").select("id, status, renegociado_em, amortizacao_habilitada, amortizacao_modo, base_juros, data_emprestimo, valor_principal, taxa_juros_mensal, amortizacao_minimo_tipo, amortizacao_minimo").eq("id", d.emprestimoId).eq("cliente_id", a.cliente_id).eq("user_id", a.user_id).maybeSingle();
  if (!e) throw new Error("Empréstimo não encontrado.");
  if (e.status !== "ativo" || e.renegociado_em) throw new Error("Este contrato não está ativo ou foi substituído por um acordo.");
  if (!e.amortizacao_habilitada || e.amortizacao_modo !== "independente" || !e.base_juros) throw new Error("Amortização independente não está liberada neste empréstimo.");
  if (d.data < e.data_emprestimo) throw new Error("A data é anterior ao empréstimo.");
  if (d.valorJuros > 0) throw new Error("Juros são enviados pela cobrança do mês.");
  const juros = Math.round(Number(e.valor_principal) * Number(e.taxa_juros_mensal)) / 100;
  const min = minimoAmortizacao(e.amortizacao_minimo_tipo, e.amortizacao_minimo, juros);
  if (Math.round(d.valorAmortizacao * 100) < Math.round(min * 100)) throw new Error(`Amortização mínima: ${min.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`);
  const caminho = `${a.user_id}/comprovantes/${a.cliente_id}/${crypto.randomUUID()}.${ext}`;
  const up = await db.storage.from("documentos").upload(caminho, bytes, { contentType: d.arquivo.tipo });
  if (up.error) throw new Error("Não foi possível enviar o arquivo.");
  const { error } = await db.from("comprovantes_pagamento").insert({
    user_id: a.user_id, cliente_id: a.cliente_id, emprestimo_id: e.id, cobranca_id: null,
    valor_juros: 0, valor_amortizacao: Math.round(d.valorAmortizacao * 100) / 100,
    data_pagamento: d.data, forma: d.forma, caminho, nome_arquivo: d.arquivo.nome.slice(0, 200) || `comprovante.${ext}`,
    dados_lidos: d.dadosLidos ?? null,
  });
  if (error) {
    await db.storage.from("documentos").remove([caminho]);
    throw new Error(error.code === "23505" ? "Já existe uma amortização aguardando o credor neste contrato." : "Não foi possível registrar o comprovante.");
  }
  return montarArea(db, a);
}

export const enviarComprovantePorCodigo = createServerFn({ method: "POST" })
  .inputValidator((d) => comprovanteSchema.parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    return gravarComprovante(db, await validarCodigo(db, data.token, data.codigo ?? ""), data);
  });

export const enviarComprovantePorConta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => comprovanteSchema.parse(d))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const a = await porToken(db, data.token);
    if (!a.codigo || a.cliente_user_id !== context.userId) throw new Error("Acesso não autorizado.");
    return gravarComprovante(db, a, data);
  });

// ---------- Montagem dos dados (somente registros existentes) ----------

async function montarArea(db: Db, a: Acesso) {
  const [{ data: cliente }, { data: credor }, { data: emps }] = await Promise.all([
    db.from("clientes").select("nome").eq("id", a.cliente_id).eq("user_id", a.user_id).maybeSingle(),
    db.from("credor_perfil").select("nome, telefone").eq("user_id", a.user_id).maybeSingle(),
    db.from("emprestimos")
      .select("id, valor_principal, taxa_juros_mensal, data_emprestimo, dia_vencimento, status, renegociado_em, data_quitacao, base_juros, amortizacao_habilitada, amortizacao_modo, juros_diario, juros_atraso_cada_dias, amortizacao_minimo_tipo, amortizacao_minimo")
      .eq("cliente_id", a.cliente_id).eq("user_id", a.user_id).order("data_emprestimo", { ascending: false }),
  ]);
  const ids = (emps ?? []).map((e) => e.id);
  const vazio = { data: [] as never[] };
  const [cob, pag, partes, forms, docs, comps] = ids.length
    ? await Promise.all([
        db.from("cobrancas_juros").select("id, emprestimo_id, mes_referencia, valor_previsto, data_vencimento, valor_pago, data_pagamento, status, desconto_antecipacao").in("emprestimo_id", ids).eq("user_id", a.user_id).is("substituida_acordo_id", null).order("mes_referencia", { ascending: false }),
        db.from("pagamentos").select("id, emprestimo_id, data_pagamento, valor_total, valor_desconto, estorno_de, created_at").in("emprestimo_id", ids).eq("user_id", a.user_id).order("data_pagamento", { ascending: false }),
        db.from("pagamento_partes").select("pagamento_id, emprestimo_id, cobranca_id, tipo, valor, mes_referencia").in("emprestimo_id", ids).eq("user_id", a.user_id),
        db.from("formalizacoes").select("emprestimo_id, pdf_final").in("emprestimo_id", ids).eq("user_id", a.user_id).eq("status", "CONCLUIDO"),
        db.from("documentos").select("emprestimo_id, nome_arquivo, caminho").in("emprestimo_id", ids).eq("user_id", a.user_id),
        db.from("comprovantes_pagamento").select("id, emprestimo_id, cobranca_id, valor_juros, valor_amortizacao, data_pagamento, forma, caminho, status, motivo_recusa, created_at").eq("cliente_id", a.cliente_id).eq("user_id", a.user_id).order("created_at", { ascending: false }),
      ])
    : [vazio, vazio, vazio, vazio, vazio, vazio];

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
      const jurosPagos = (partes.data ?? []).filter((x) => x.cobranca_id === c.id && (x.tipo === "juros_periodo" || x.tipo === "desconto")).reduce((t, x) => t + Number(x.valor), 0);
      const jurosRestantes = c.data_pagamento || c.status === "pago" ? 0 : Math.max(0, Math.round((cc.valor_previsto - Math.max(jurosPagos, cc.valor_pago ?? 0)) * 100) / 100);
      const valorAtualizado = valorComAtraso(cc, Number(e.juros_diario ?? 0), hoje, Number(e.juros_atraso_cada_dias ?? 1));
      return { id: c.id, desconto: Number(c.desconto_antecipacao ?? 0), jurosRestantes, valorAtualizado, mes: c.mes_referencia, previsto: cc.valor_previsto, vencimento: c.data_vencimento, pago: cc.valor_pago, dataPagamento: c.data_pagamento, situacao: statusCobranca(cc, hoje) };
    });
    const pagamentos = (pag.data ?? []).filter((p) => p.emprestimo_id === e.id).map((p) => ({
      data: p.data_pagamento, total: Number(p.valor_total), desconto: Number(p.valor_desconto), estorno: !!p.estorno_de,
      partes: (partes.data ?? []).filter((x) => x.pagamento_id === p.id).map((x) => ({ tipo: x.tipo, valor: Number(x.valor) })),
    }));
    const comprovantes = await Promise.all((comps.data ?? []).filter((k) => k.emprestimo_id === e.id).map(async (k) => ({
      id: k.id, cobrancaId: k.cobranca_id, status: k.status as "aguardando" | "confirmado" | "recusado",
      juros: Number(k.valor_juros), amortizacao: Number(k.valor_amortizacao), data: k.data_pagamento,
      forma: FORMAS_PAGAMENTO[k.forma as keyof typeof FORMAS_PAGAMENTO] ?? k.forma, motivo: k.motivo_recusa, url: await assinar(k.caminho),
    })));
    const arquivos: { nome: string; url: string }[] = [];
    for (const f of (forms.data ?? []).filter((f) => f.emprestimo_id === e.id && f.pdf_final)) {
      const u = await assinar(f.pdf_final!); if (u) arquivos.push({ nome: "Contrato assinado (formalização digital)", url: u });
    }
    for (const d of (docs.data ?? []).filter((d) => d.emprestimo_id === e.id)) {
      const u = await assinar(d.caminho); if (u) arquivos.push({ nome: d.nome_arquivo, url: u });
    }
    return {
      id: e.id,
      ativo: e.status === "ativo" && !e.renegociado_em,
      renegociado: !!e.renegociado_em,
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
      jurosAtrasoCadaDias: Number(e.juros_atraso_cada_dias ?? 1),
      amortizacaoHabilitada: e.status === "ativo" && !e.renegociado_em && !!e.amortizacao_habilitada,
      amortizacaoIndependente: e.status === "ativo" && !e.renegociado_em && !!e.amortizacao_habilitada && e.amortizacao_modo === "independente" && !!e.base_juros,
      minimoTipo: (e.amortizacao_minimo_tipo ?? null) as string | null,
      minimoValor: e.amortizacao_minimo == null ? null : Number(e.amortizacao_minimo),
      cobrancas,
      comprovantes,
      pagamentos,
      arquivos,
    };
  }));

  const { data: inds } = await db.from("emprestimos").select("id, data_emprestimo, bonus_indicacao_pago_em, clientes!emprestimos_cliente_id_fkey(nome), cobrancas_juros(mes_referencia, status)")
    .eq("user_id", a.user_id).eq("indicador_cliente_id", a.cliente_id);
  const indicacoes = (inds ?? []).map((i: any) => ({
    id: i.id as string, data: i.data_emprestimo as string,
    nome: String(i.clientes?.nome ?? "").trim().split(/\s+/)[0] ?? "",
    status: statusIndicacao(i.cobrancas_juros ?? [], i.bonus_indicacao_pago_em),
  }));
  return {
    linkIndicacao: `/pedir/${a.user_id}?ind=${a.cliente_id}`,
    indicacoes,
    primeiroNome: (cliente?.nome ?? "").trim().split(/\s+/)[0] ?? "",
    credor: { nome: credor?.nome ?? "Seu credor", telefone: credor?.telefone ?? null },
    contratos,
  };
}

export type AreaCliente = Awaited<ReturnType<typeof montarArea>>;
