import { supabase } from "@/integrations/supabase/client";

import { jurosDoPeriodo, type Amortizacao } from "./baseJuros";

import {
  hojeISO,
  mesLimiteCobranca,
  mesRef,
  mesesDevidos,
  vencimentoDoMes,
  type Cliente,
  type Cobranca,
  type Emprestimo,
} from "./finance";

const userId = async () => {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Sessão expirada");
  return data.user.id;
};

export const editarDatasEmprestimo = async (id: string, data: string, dia: number) => {
  const { error } = await supabase.rpc("editar_datas_emprestimo", { _emprestimo: id, _data: data, _dia: dia });
  if (error) throw error;
};

export const listarClientes = async (): Promise<Cliente[]> => {
  const { data, error } = await supabase
    .from("clientes")
    .select("id, nome, cpf, telefone, observacoes, antecipacao_ativa, antecipacao_dias, antecipacao_desconto")
    .order("nome");
  if (error) throw error;
  return data as Cliente[];
};

export const salvarCliente = async (input: {
  id?: string;
  nome: string;
  cpf?: string;
  telefone: string;
  observacoes: string;
  antecipacao_ativa?: boolean;
  antecipacao_dias?: number;
  antecipacao_desconto?: number;
}) => {
  if (input.id) {
    const { error } = await supabase
      .from("clientes")
      .update({
        ...(input.antecipacao_ativa !== undefined ? { antecipacao_ativa: input.antecipacao_ativa, antecipacao_dias: input.antecipacao_dias ?? 7, antecipacao_desconto: input.antecipacao_desconto ?? 5 } : {}),
        nome: input.nome,
        ...(input.cpf !== undefined ? { cpf: input.cpf || null } : {}),
        telefone: input.telefone || null,
        observacoes: input.observacoes || null,
      })
      .eq("id", input.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from("clientes").insert({
    user_id: await userId(),
    nome: input.nome,
    telefone: input.telefone || null,
    observacoes: input.observacoes || null,
  });
  if (error) throw error;
};

/** Exclui o cliente com tudo que é dele: empréstimos, cobranças, quitações e documentos. */
export const excluirCliente = async (id: string) => {
  const { data: emps, error: e1 } = await supabase.from("emprestimos").select("id").eq("cliente_id", id);
  if (e1) throw e1;
  const ids = (emps ?? []).map((e) => e.id);
  const { data: docs, error: e2 } = await supabase.from("documentos").select("caminho").eq("cliente_id", id);
  if (e2) throw e2;
  if (docs?.length) await supabase.storage.from("documentos").remove(docs.map((d) => d.caminho));
  // Comprovantes somem em cascata no banco; aqui só limpa os arquivos.
  const { data: comps } = await supabase.from("comprovantes_pagamento").select("caminho").eq("cliente_id", id);
  if (comps?.length) await supabase.storage.from("documentos").remove(comps.map((c) => c.caminho));
  const passos = [
    supabase.from("documentos").delete().eq("cliente_id", id),
    ...(ids.length
      ? [
          supabase.from("cobrancas_juros").delete().in("emprestimo_id", ids),
          supabase.from("quitacoes").delete().in("emprestimo_id", ids),
          supabase.from("formalizacoes").update({ emprestimo_id: null }).in("emprestimo_id", ids),
        ]
      : []),
    supabase.from("formalizacoes").update({ cliente_id: null }).eq("cliente_id", id),
  ];
  for (const p of passos) {
    const { error } = await p;
    if (error) throw error;
  }
  const { error: e3 } = await supabase.from("emprestimos").delete().eq("cliente_id", id);
  if (e3) throw e3;
  const { error } = await supabase.from("clientes").delete().eq("id", id);
  if (error) throw error;
};

export const listarEmprestimos = async (): Promise<Emprestimo[]> => {
  const { data, error } = await supabase
    .from("emprestimos")
    .select(
      "id, cliente_id, valor_principal, taxa_juros_mensal, data_emprestimo, dia_vencimento, status, renegociado_em, data_quitacao, observacoes, juros_diario, juros_atraso_cada_dias, socio_id, taxa_socio, base_juros, amortizacao_habilitada, amortizacao_modo, tipo_participacao_socio, amortizacao_minimo_tipo, amortizacao_minimo",
    )
    .order("data_emprestimo", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((e) => ({
    ...e,
    status: e.renegociado_em ? "renegociado" : e.status,
    valor_principal: Number(e.valor_principal),
    taxa_juros_mensal: Number(e.taxa_juros_mensal),
    juros_diario: Number(e.juros_diario ?? 0),
    juros_atraso_cada_dias: Number(e.juros_atraso_cada_dias ?? 1),
    taxa_socio: e.taxa_socio === null ? null : Number(e.taxa_socio),
  })) as Emprestimo[];
};

/** Partes de principal do histórico (amortizações e seus estornos negativos). */
export const listarAmortizacoes = async (): Promise<Amortizacao[]> => {
  const { data, error } = await supabase
    .from("pagamento_partes")
    .select("emprestimo_id, valor, mes_referencia")
    .eq("tipo", "principal");
  if (error) throw error;
  return (data ?? []).map((a) => ({ ...a, valor: Number(a.valor) }));
};

/** Liga/desliga a amortização; o banco registra no histórico quem mudou, quando e antes/depois. */
export const definirAmortizacao = async (id: string, habilitada: boolean) => {
  const { error } = await supabase.from("emprestimos").update({ amortizacao_habilitada: habilitada }).eq("id", id);
  if (error) throw error;
};

export const definirModoAmortizacao = async (id: string, modo: "junto_juros" | "independente") => {
  const { error } = await supabase.from("emprestimos").update({ amortizacao_modo: modo }).eq("id", id);
  if (error) throw error;
};

export const definirMinimoAmortizacao = async (id: string, tipo: "percentual_juros" | "valor" | null, valor: number | null) => {
  const { error } = await supabase.from("emprestimos").update({ amortizacao_minimo_tipo: tipo, amortizacao_minimo: tipo ? valor : null }).eq("id", id);
  if (error) throw error;
};

export const atualizarJurosDiario = async (id: string, valor: number, cadaDias = 1) => {
  const { error } = await supabase.from("emprestimos").update({ juros_diario: valor, juros_atraso_cada_dias: Math.max(1, Math.floor(cadaDias)) }).eq("id", id);
  if (error) throw error;
};

export const criarEmprestimo = async (input: {
  cliente_id: string;
  valor_principal: number;
  taxa_juros_mensal: number;
  data_emprestimo: string;
  dia_vencimento: number;
  observacoes: string;
}) => {
  const { error } = await supabase.from("emprestimos").insert({
    user_id: await userId(),
    cliente_id: input.cliente_id,
    valor_principal: input.valor_principal,
    taxa_juros_mensal: input.taxa_juros_mensal,
    data_emprestimo: input.data_emprestimo,
    dia_vencimento: input.dia_vencimento,
    observacoes: input.observacoes || null,
  });
  if (error) throw error;
};

export const excluirEmprestimo = async (id: string) => {
  const { error } = await supabase.from("emprestimos").delete().eq("id", id);
  if (error) throw error;
};

export const listarCobrancas = async (): Promise<Cobranca[]> => {
  const { data, error } = await supabase
    .from("cobrancas_juros")
    .select(
      "id, emprestimo_id, mes_referencia, valor_previsto, data_vencimento, valor_pago, data_pagamento, status, pago_registrado_em, desconto_antecipacao",
    )
    .is("substituida_acordo_id", null)
    .order("data_vencimento");
  if (error) throw error;
  return (data ?? []).map((c) => ({
    ...c,
    valor_previsto: Number(c.valor_previsto),
    valor_pago: c.valor_pago === null ? null : Number(c.valor_pago),
  })) as Cobranca[];
};

/**
 * Gera as cobranças de juros que faltam para os empréstimos ativos
 * (uma por mês, valor = principal x taxa) e atualiza o status das
 * cobranças vencidas para "atrasado".
 */
export const sincronizarCobrancas = async (
  emprestimos: Emprestimo[],
  cobrancas: Cobranca[],
  amortizacoes: Amortizacao[] = [],
) => {
  const uid = await userId();
  const existentes = new Set(cobrancas.map((c) => `${c.emprestimo_id}|${c.mes_referencia}`));
  const porEmprestimo = new Map<string, Cobranca[]>();
  for (const c of cobrancas) {
    const lista = porEmprestimo.get(c.emprestimo_id) ?? [];
    lista.push(c);
    porEmprestimo.set(c.emprestimo_id, lista);
  }
  const novas = emprestimos
    .filter((e) => e.status === "ativo")
    .flatMap((e) =>
      mesesDevidos(e, mesLimiteCobranca(e, porEmprestimo.get(e.id) ?? []))
        .filter((mes) => !existentes.has(`${e.id}|${mes}`))
        .map((mes) => ({
          user_id: uid,
          emprestimo_id: e.id,
          mes_referencia: mes,
          valor_previsto: jurosDoPeriodo(e, amortizacoes, mes),
          data_vencimento: vencimentoDoMes(mes, e.dia_vencimento),
          status: "pendente",
        })),
    );

  let mudou = false;
  if (novas.length) {
    const { error } = await supabase
      .from("cobrancas_juros")
      .upsert(novas, { onConflict: "emprestimo_id,mes_referencia", ignoreDuplicates: true });
    if (error) throw error;
    mudou = true;
  }

  const atrasadas = cobrancas
    .filter((c) => !c.data_pagamento && c.status !== "atrasado" && c.data_vencimento < hojeISO())
    .map((c) => c.id);
  if (atrasadas.length) {
    const { error } = await supabase
      .from("cobrancas_juros")
      .update({ status: "atrasado" })
      .in("id", atrasadas);
    if (error) throw error;
    mudou = true;
  }

  return mudou;
};

export const registrarPagamento = async (input: {
  cobranca_id: string;
  valor_pago: number;
  data_pagamento: string;
  ja_pago: number;
  aplicar_desconto?: boolean;
}) => {
  const { error } = await supabase.rpc("registrar_juros_com_antecipacao", {
    _cobranca: input.cobranca_id,
    _valor: input.valor_pago,
    _ja_pago: input.ja_pago,
    _data: input.data_pagamento,
    _aplicar_desconto: input.aplicar_desconto ?? false,
  });
  if (error) throw error;
};

export const desfazerPagamento = async (cobranca_id: string, vencimento: string) => {
  const { error } = await supabase
    .from("cobrancas_juros")
    .update({
      valor_pago: null,
      desconto_antecipacao: 0,
      data_pagamento: null,
      status: vencimento < hojeISO() ? "atrasado" : "pendente",
    })
    .eq("id", cobranca_id);
  if (error) throw error;
};

/**
 * Quita o empréstimo: encerra o contrato, registra a baixa do principal e
 * marca a cobrança de juros do mês da quitação como paga pelo valor cheio
 * (não existe pró-rata).
 */
export const quitarEmprestimo = async (input: {
  emprestimo: Emprestimo;
  data_quitacao: string;
  valor_principal_pago: number;
  amortizacoes?: Amortizacao[];
}) => {
  const uid = await userId();
  const { emprestimo, data_quitacao } = input;
  const mes = mesRef(data_quitacao);
  const juros = jurosDoPeriodo(emprestimo, input.amortizacoes ?? [], mes);

  const { error: erroQuitacao } = await supabase.from("quitacoes").insert({
    user_id: uid,
    emprestimo_id: emprestimo.id,
    data_quitacao,
    valor_principal_pago: input.valor_principal_pago,
  });
  if (erroQuitacao) throw erroQuitacao;

  const { error: erroCobranca } = await supabase.from("cobrancas_juros").upsert(
    {
      user_id: uid,
      emprestimo_id: emprestimo.id,
      mes_referencia: mes,
      valor_previsto: juros,
      data_vencimento: vencimentoDoMes(mes, emprestimo.dia_vencimento),
      valor_pago: juros,
      data_pagamento: data_quitacao,
      status: "pago",
    },
    { onConflict: "emprestimo_id,mes_referencia" },
  );
  if (erroCobranca) throw erroCobranca;

  const { error: erroEmprestimo } = await supabase
    .from("emprestimos")
    .update({ status: "quitado", data_quitacao })
    .eq("id", emprestimo.id);
  if (erroEmprestimo) throw erroEmprestimo;

  // Nenhuma cobrança posterior ao mês da quitação deve existir.
  const { error: erroFuturas } = await supabase
    .from("cobrancas_juros")
    .delete()
    .eq("emprestimo_id", emprestimo.id)
    .gt("mes_referencia", mes);
  if (erroFuturas) throw erroFuturas;
};

export type Documento = {
  id: string;
  cliente_id: string;
  emprestimo_id: string | null;
  nome_arquivo: string;
  caminho: string;
};

export const listarDocumentos = async (): Promise<Documento[]> => {
  const { data, error } = await supabase
    .from("documentos")
    .select("id, cliente_id, emprestimo_id, nome_arquivo, caminho")
    .order("nome_arquivo");
  if (error) throw error;
  return (data ?? []) as Documento[];
};

/** Credor anexa um documento (RG, CPF, comprovante de endereço...) direto na ficha do cliente. */
export async function anexarDocumentoCliente(clienteId: string, rotulo: string, arquivo: File) {
  if (arquivo.size > 15 * 1024 * 1024) throw new Error("Arquivo maior que 15 MB.");
  if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(arquivo.type)) throw new Error("Envie foto (JPG/PNG) ou PDF.");
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Sessão expirada");
  const ext = arquivo.type === "application/pdf" ? "pdf" : arquivo.type.split("/")[1];
  const caminho = `${u.user.id}/clientes/${clienteId}/${Date.now()}.${ext}`;
  const up = await supabase.storage.from("documentos").upload(caminho, arquivo, { contentType: arquivo.type });
  if (up.error) throw new Error("Falha ao enviar o arquivo.");
  const { error } = await supabase
    .from("documentos")
    .insert({ user_id: u.user.id, cliente_id: clienteId, nome_arquivo: `${rotulo} · ${new Date().toLocaleDateString("pt-BR")}.${ext}`, caminho });
  if (error) {
    await supabase.storage.from("documentos").remove([caminho]);
    throw new Error("Não foi possível salvar o documento.");
  }
}

/** Link temporário (1h) para abrir o PDF guardado no armazenamento privado. */
export const urlDocumento = async (caminho: string) => {
  const { data, error } = await supabase.storage.from("documentos").createSignedUrl(caminho, 3600);
  if (error) throw error;
  return data.signedUrl;
};

export const listarQuitacoes = async () => {
  const { data, error } = await supabase
    .from("quitacoes")
    .select("id, emprestimo_id, data_quitacao, valor_principal_pago")
    .order("data_quitacao", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((q) => ({
    ...q,
    valor_principal_pago: Number(q.valor_principal_pago),
  }));
};

export type PerfilCredor = {
  nome: string;
  cpf: string;
  telefone: string | null;
  cidade: string | null;
  chave_pix: string | null;
  taxa_padrao: number | null;
  dia_vencimento_padrao: number | null;
};

/** Dados de quem empresta: chave Pix para a cobrança e taxa usada nas respostas. */
export const listarPerfilCredor = async (): Promise<PerfilCredor | null> => {
  const { data, error } = await supabase
    .from("credor_perfil")
    .select("nome, cpf, telefone, cidade, chave_pix, taxa_padrao, dia_vencimento_padrao")
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    ...data,
    taxa_padrao: data.taxa_padrao === null ? null : Number(data.taxa_padrao),
    dia_vencimento_padrao:
      data.dia_vencimento_padrao === null ? null : Number(data.dia_vencimento_padrao),
  } as PerfilCredor;
};

export type Socio = {
  id: string;
  nome: string;
  telefone: string | null;
  convite_token: string;
  socio_user_id: string | null;
};

export const listarSocios = async (): Promise<Socio[]> => {
  const { data, error } = await supabase
    .from("socios")
    .select("id, nome, telefone, convite_token, socio_user_id")
    .eq("user_id", await userId())
    .order("nome");
  if (error) throw error;
  return (data ?? []) as Socio[];
};

export const criarSocio = async (input: { nome: string; telefone: string }) => {
  const { error } = await supabase
    .from("socios")
    .insert({ user_id: await userId(), nome: input.nome, telefone: input.telefone || null });
  if (error) throw error;
};

export const excluirSocio = async (id: string) => {
  const { error } = await supabase.from("socios").delete().eq("id", id);
  if (error) throw error;
};

/** Define de quem é o capital do empréstimo e a parte do sócio nos juros. */
export const definirSocioEmprestimo = async (id: string, socio_id: string | null, taxa_socio: number | null) => {
  const { error } = await supabase
    .from("emprestimos")
    .update({ socio_id, taxa_socio: socio_id ? taxa_socio : null })
    .eq("id", id);
  if (error) throw error;
};

export type MudancaAmortizacao = { emprestimo_id: string; anterior: boolean; novo: boolean; created_at: string };

/** Histórico de liga/desliga da amortização (mais recente primeiro). */
export const listarHistoricoAmortizacao = async (): Promise<MudancaAmortizacao[]> => {
  const { data, error } = await supabase
    .from("amortizacao_historico")
    .select("emprestimo_id, anterior, novo, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
};
