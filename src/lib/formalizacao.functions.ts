import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ETAPAS_CLIENTE,
  cpfValido,
  cpfVinculadoConfere,
  soDig,
  statusEfetivo,
  validarCliente,
  type DadosCliente,
  type DadosCredor,
  type StatusFormalizacao,
} from "./formalizacao";
import { jurosDoPeriodo, saldoDevedor, type BaseJuros } from "./baseJuros";
import { mesAtual, somaMeses } from "./finance";
import { gerarPdfPromissoria, novoToken, pareceAssinado, sha256 } from "./formalizacao.server";

const BUCKET = "documentos";
const MAX = 15 * 1024 * 1024;
const ip = () =>
  getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

async function carregar(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Link inválido.");
  const db = await admin();
  const { data, error } = await db.from("formalizacoes").select("*").eq("token_hash", await sha256(token)).maybeSingle();
  if (error) throw new Error("Falha ao carregar.");
  if (!data) throw new Error("Link inválido.");
  return { db, f: data };
}

async function evento(db: Awaited<ReturnType<typeof admin>>, f: { id: string; user_id: string }, tipo: string, descricao: string) {
  await db.from("formalizacao_eventos").insert({ formalizacao_id: f.id, user_id: f.user_id, tipo, descricao, ator: "cliente", ip: ip() });
}

function exigirEtapaCliente(f: { status: string; expira_em: string }) {
  const s = statusEfetivo(f.status as StatusFormalizacao, f.expira_em);
  if (s === "EXPIRADO") throw new Error("Este link expirou. Peça um novo ao credor.");
  if (!ETAPAS_CLIENTE.includes(s)) throw new Error("Esta etapa já foi concluída.");
}

const tokenSchema = z.object({ token: z.string() });

/** Dados públicos exibidos ao cliente (sem campos internos). */
export const obterFormalizacaoPublica = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { db, f } = await carregar(data.token);
    let status = statusEfetivo(f.status as StatusFormalizacao, f.expira_em);
    if (status === "LINK_GERADO") {
      await db.from("formalizacoes").update({ status: "AGUARDANDO_PREENCHIMENTO" }).eq("id", f.id);
      await evento(db, f, "VISUALIZADO", "Cliente abriu o link");
      status = "AGUARDANDO_PREENCHIMENTO";
    }
    const credor = f.credor as DadosCredor;
    let pdfUrl: string | null = null;
    if (f.pdf_gerado && ETAPAS_CLIENTE.includes(status)) {
      const { data: u } = await db.storage.from(BUCKET).createSignedUrl(f.pdf_gerado, 3600);
      pdfUrl = u?.signedUrl ?? null;
    }
    // Disponibilidade atual da amortização, lida ao vivo do contrato (sem novo link).
    let amortizacao: {
      habilitada: boolean; base: BaseJuros | null; saldo: number; jurosMes: number; minimo: number; telefoneCredor: string | null;
    } | null = null;
    if (f.emprestimo_id && f.status === "CONCLUIDO") {
      const { data: e } = await db
        .from("emprestimos")
        .select("id, status, renegociado_em, valor_principal, taxa_juros_mensal, base_juros, amortizacao_habilitada")
        .eq("id", f.emprestimo_id)
        .eq("user_id", f.user_id)
        .maybeSingle();
      if (e && e.status === "ativo" && !e.renegociado_em) {
        const { data: partes } = await db
          .from("pagamento_partes")
          .select("emprestimo_id, valor, mes_referencia")
          .eq("emprestimo_id", e.id)
          .eq("tipo", "principal");
        const amort = (partes ?? []).map((a) => ({ ...a, valor: Number(a.valor) }));
        const emp = { ...e, valor_principal: Number(e.valor_principal), taxa_juros_mensal: Number(e.taxa_juros_mensal) };
        const jurosMes = jurosDoPeriodo(emp, amort, somaMeses(mesAtual(), 1));
        amortizacao = {
          habilitada: !!e.amortizacao_habilitada,
          base: (e.base_juros ?? null) as BaseJuros | null,
          saldo: saldoDevedor(emp, amort),
          jurosMes,
          minimo: Math.round(jurosMes * 300) / 100,
          telefoneCredor: credor.telefone ?? null,
        };
      }
    }
    return {
      status,
      amortizacao,
      expiraEm: f.expira_em,
      credor: { nome: credor.nome, cidade: credor.cidade ?? null },
      valor: Number(f.valor_principal),
      taxa: Number(f.taxa_juros_mensal),
      periodicidade: f.periodicidade,
      dataInicio: f.data_inicio,
      dataVencimento: f.data_vencimento,
      diaVencimento: f.dia_vencimento,
      condicoes: f.condicoes,
      baseJuros: (f.base_juros ?? null) as BaseJuros | null,
      cliente: (ETAPAS_CLIENTE.includes(status) ? f.cliente : {}) as Partial<DadosCliente>,
      clienteVinculado: !!f.cliente_id,
      cpfFixo: !!f.cliente_id && cpfValido((f.cliente as Partial<DadosCliente>).cpf ?? ""),
      anexos: f.anexos.length,
      pdfUrl,
    };
  });

const clienteSchema = z.object({
  nome: z.string().max(200).default(""),
  cpf: z.string().max(20).default(""),
  rg: z.string().max(30).default(""),
  nascimento: z.string().max(10).default(""),
  telefone: z.string().max(20).default(""),
  email: z.string().max(200).default(""),
  endereco: z.string().max(400).default(""),
  cep: z.string().max(10).default(""),
});

export const salvarProgresso = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: z.string(), cliente: clienteSchema }).parse(d))
  .handler(async ({ data }) => {
    const { db, f } = await carregar(data.token);
    exigirEtapaCliente(f);
    const cliente = { ...data.cliente, cpf: soDig(data.cliente.cpf), cep: soDig(data.cliente.cep) };
    if (f.cliente_id) {
      const { data: vinculado } = await db.from("clientes").select("cpf").eq("id", f.cliente_id).eq("user_id", f.user_id).maybeSingle();
      if (!vinculado) throw new Error("O cliente selecionado não foi encontrado.");
      const cpfCadastroValido = cpfValido(vinculado.cpf ?? "");
      if (cpfCadastroValido && !cpfVinculadoConfere(vinculado.cpf, cliente.cpf))
        throw new Error("Esta proposta pertence a um cliente já cadastrado. O CPF deve ser o mesmo dessa ficha.");
      if (!cpfCadastroValido) {
        if (!cpfValido(cliente.cpf)) throw new Error("Informe um CPF válido para completar a ficha deste cliente.");
        const { data: duplicado } = await db.from("clientes").select("id").eq("user_id", f.user_id).eq("cpf", cliente.cpf).neq("id", f.cliente_id).maybeSingle();
        if (duplicado) throw new Error("Este CPF já pertence a outro cliente. Avise o credor para corrigir a seleção.");
      }
    }
    // Alterar dados invalida a promissória já gerada
    const { error } = await db
      .from("formalizacoes")
      .update({ cliente, status: "AGUARDANDO_PREENCHIMENTO", pdf_gerado: null })
      .eq("id", f.id);
    if (error) throw new Error("Não foi possível salvar.");
    return { ok: true };
  });

export const enviarAnexo = createServerFn({ method: "POST" })
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("Envio inválido.");
    const token = d.get("token"), arquivo = d.get("arquivo");
    if (typeof token !== "string" || !(arquivo instanceof File)) throw new Error("Envio inválido.");
    return { token, arquivo };
  })
  .handler(async ({ data }) => {
    const { db, f } = await carregar(data.token);
    exigirEtapaCliente(f);
    const { arquivo } = data;
    if (arquivo.size > MAX) throw new Error("Arquivo maior que 15 MB.");
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(arquivo.type)) throw new Error("Envie foto (JPG/PNG) ou PDF.");
    if (f.anexos.length >= 4) throw new Error("Limite de 4 anexos.");
    const ext = arquivo.type === "application/pdf" ? "pdf" : arquivo.type.split("/")[1];
    const caminho = `${f.user_id}/formalizacoes/${f.id}/anexo-${Date.now()}.${ext}`;
    const { error } = await db.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type });
    if (error) throw new Error("Falha ao enviar o anexo.");
    await db.from("formalizacoes").update({ anexos: [...f.anexos, caminho] }).eq("id", f.id);
    await evento(db, f, "ANEXO", "Cliente anexou documento de identificação");
    return { total: f.anexos.length + 1 };
  });

export const gerarPromissoria = createServerFn({ method: "POST" })
  .inputValidator((d) => tokenSchema.parse(d))
  .handler(async ({ data }) => {
    const { db, f } = await carregar(data.token);
    exigirEtapaCliente(f);
    const cliente = f.cliente as DadosCliente;
    const erro = validarCliente(cliente);
    if (erro) throw new Error(erro);
    const credor = f.credor as DadosCredor;
    let bytes: Uint8Array;
    try {
      bytes = await gerarPdfPromissoria({
      id: f.id,
      valor: Number(f.valor_principal),
      taxa: Number(f.taxa_juros_mensal),
      periodicidade: f.periodicidade,
      dataInicio: f.data_inicio,
      dataVencimento: f.data_vencimento,
      diaVencimento: f.dia_vencimento,
      condicoes: f.condicoes,
      baseJuros: (f.base_juros ?? null) as BaseJuros | null,
      local: f.local_emissao || credor.cidade || "Brasil",
      emissao: new Date().toISOString().slice(0, 10),
      credor,
      cliente,
    });
    } catch (e) {
      console.error("gerarPromissoria: falha no PDF", e);
      throw new Error("Não foi possível montar a promissória. Confira se os dados não têm emojis ou símbolos e tente de novo.");
    }
    const caminho = `${f.user_id}/formalizacoes/${f.id}/promissoria-${Date.now()}.pdf`;
    const { error } = await db.storage.from(BUCKET).upload(caminho, bytes, { contentType: "application/pdf" });
    if (error) {
      console.error("gerarPromissoria: falha no upload", error);
      throw new Error("Falha ao salvar a promissória. Tente de novo em instantes.");
    }
    await db.from("formalizacoes").update({ pdf_gerado: caminho, status: "AGUARDANDO_ASSINATURA_CLIENTE" }).eq("id", f.id);
    await evento(db, f, "PDF_GERADO", "Promissória gerada com os dados do cliente");
    const { data: u } = await db.storage.from(BUCKET).createSignedUrl(caminho, 3600);
    return { pdfUrl: u?.signedUrl ?? null };
  });

export const enviarAssinadoCliente = createServerFn({ method: "POST" })
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("Envio inválido.");
    const token = d.get("token"), arquivo = d.get("arquivo"), aceite = d.get("aceite");
    if (typeof token !== "string" || !(arquivo instanceof File)) throw new Error("Envio inválido.");
    if (aceite !== "sim") throw new Error("É preciso aceitar os termos.");
    return { token, arquivo };
  })
  .handler(async ({ data }) => {
    const { db, f } = await carregar(data.token);
    exigirEtapaCliente(f);
    if (f.status !== "AGUARDANDO_ASSINATURA_CLIENTE" || !f.pdf_gerado) throw new Error("Gere a promissória antes.");
    if (data.arquivo.size > MAX || data.arquivo.type !== "application/pdf") throw new Error("Envie o PDF assinado (até 15 MB).");
    const bytes = new Uint8Array(await data.arquivo.arrayBuffer());
    if (!pareceAssinado(bytes))
      throw new Error("Não encontramos assinatura digital neste PDF. Assine pelo GOV.BR e envie o arquivo baixado de lá.");
    const caminho = `${f.user_id}/formalizacoes/${f.id}/assinado-cliente-${Date.now()}.pdf`;
    const { error } = await db.storage.from(BUCKET).upload(caminho, bytes, { contentType: "application/pdf" });
    if (error) throw new Error("Falha ao enviar.");
    await db
      .from("formalizacoes")
      .update({ pdf_cliente_assinado: caminho, status: "AGUARDANDO_REVISAO_ADMINISTRADOR" })
      .eq("id", f.id);
    await evento(db, f, "ASSINADO_CLIENTE", "Cliente aceitou os termos e enviou o PDF assinado no GOV.BR");
    return { ok: true };
  });

/** Credor: cria a proposta e devolve o link (o token só existe nesta resposta). */
export const criarFormalizacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        valor: z.number().positive().max(100_000_000),
        taxa: z.number().min(0).max(100),
        dataInicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        dataVencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        diaVencimento: z.number().int().min(1).max(31),
        condicoes: z.string().max(2000),
        local: z.string().max(120),
        validadeDias: z.number().int().min(1).max(60),
        baseJuros: z.enum(["valor_original", "saldo_devedor"]),
        clienteId: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (data.dataVencimento < data.dataInicio) throw new Error("O vencimento deve ser depois da data de início.");
    const { data: credor } = await supabase.from("credor_perfil").select("*").eq("user_id", userId).maybeSingle();
    if (!credor) throw new Error("Preencha seus dados de credor primeiro.");
    let vinculado: { id: string; nome: string; cpf: string | null; telefone: string | null } | null = null;
    if (data.clienteId) {
      const { data: cliente } = await supabase
        .from("clientes")
        .select("id, nome, cpf, telefone")
        .eq("id", data.clienteId)
        .eq("user_id", userId)
        .maybeSingle();
      if (!cliente) throw new Error("Cliente não encontrado.");
      vinculado = cliente;
    }
    const token = novoToken();
    const { data: f, error } = await supabase
      .from("formalizacoes")
      .insert({
        user_id: userId,
        token_hash: await sha256(token),
        expira_em: new Date(Date.now() + data.validadeDias * 86400000).toISOString(),
        valor_principal: data.valor,
        taxa_juros_mensal: data.taxa,
        data_inicio: data.dataInicio,
        data_vencimento: data.dataVencimento,
        dia_vencimento: data.diaVencimento,
        condicoes: data.condicoes || null,
        base_juros: data.baseJuros,
        local_emissao: data.local || credor.cidade,
        cliente_id: vinculado?.id ?? null,
        cliente: vinculado ? { nome: vinculado.nome, cpf: cpfValido(vinculado.cpf ?? "") ? vinculado.cpf : "", telefone: vinculado.telefone ?? "" } : {},
        credor: { nome: credor.nome, cpf: credor.cpf, rg: credor.rg, endereco: credor.endereco, cidade: credor.cidade, telefone: credor.telefone, email: credor.email },
      })
      .select("id")
      .single();
    if (error) throw new Error("Não foi possível criar a proposta.");
    await supabase.from("formalizacao_eventos").insert({ formalizacao_id: f.id, user_id: userId, tipo: "CRIADO", descricao: `Proposta criada e link gerado (juros sobre ${data.baseJuros === "saldo_devedor" ? "o saldo devedor" : "o valor original"})`, ator: "credor" });
    return { id: f.id, token };
  });

/** Credor: invalida o link anterior e gera outro, renovando a validade. */
export const renovarLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), validadeDias: z.number().int().min(1).max(60) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: f } = await supabase.from("formalizacoes").select("status").eq("id", data.id).maybeSingle();
    if (!f) throw new Error("Não encontrada.");
    if (!ETAPAS_CLIENTE.includes(f.status as StatusFormalizacao)) throw new Error("O cliente já concluiu sua etapa.");
    const token = novoToken();
    const { error } = await supabase
      .from("formalizacoes")
      .update({ token_hash: await sha256(token), expira_em: new Date(Date.now() + data.validadeDias * 86400000).toISOString() })
      .eq("id", data.id);
    if (error) throw new Error("Falha ao renovar.");
    await supabase.from("formalizacao_eventos").insert({ formalizacao_id: data.id, user_id: userId, tipo: "LINK_RENOVADO", descricao: "Novo link gerado (o anterior deixou de funcionar)", ator: "credor" });
    return { token };
  });

/** Credor: envia o PDF com as duas assinaturas e conclui. */
export const enviarAssinadoCredor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    if (!(d instanceof FormData)) throw new Error("Envio inválido.");
    const id = d.get("id"), arquivo = d.get("arquivo");
    if (typeof id !== "string" || !(arquivo instanceof File)) throw new Error("Envio inválido.");
    return { id, arquivo };
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: f } = await supabase.from("formalizacoes").select("id, status").eq("id", data.id).maybeSingle();
    if (!f || f.status !== "AGUARDANDO_ASSINATURA_CREDOR") throw new Error("Aprove a formalização antes de assinar.");
    if (data.arquivo.size > MAX || data.arquivo.type !== "application/pdf") throw new Error("Envie o PDF assinado (até 15 MB).");
    const bytes = new Uint8Array(await data.arquivo.arrayBuffer());
    if (!pareceAssinado(bytes)) throw new Error("Não encontramos assinatura digital neste PDF.");
    const caminho = `${userId}/formalizacoes/${f.id}/final-${Date.now()}.pdf`;
    const { error } = await supabase.storage.from(BUCKET).upload(caminho, bytes, { contentType: "application/pdf" });
    if (error) throw new Error("Falha ao enviar.");
    await supabase.from("formalizacoes").update({ pdf_final: caminho, status: "CONCLUIDO" }).eq("id", f.id);
    await supabase.from("formalizacao_eventos").insert({ formalizacao_id: f.id, user_id: userId, tipo: "ASSINADO_CREDOR", descricao: "Credor assinou no GOV.BR; documento final armazenado", ator: "credor" });
    return { ok: true };
  });
