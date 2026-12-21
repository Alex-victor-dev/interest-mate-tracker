import { divisaoDoPeriodo, type Amortizacao, type EmprestimoDivisao } from "./baseJuros";

export type Cliente = {
  id: string;
  nome: string;
  cpf: string | null;
  telefone: string | null;
  observacoes: string | null;
  antecipacao_ativa?: boolean;
  antecipacao_dias?: number;
  antecipacao_desconto?: number;
};

export type Emprestimo = {
  id: string;
  cliente_id: string;
  valor_principal: number;
  taxa_juros_mensal: number;
  data_emprestimo: string;
  dia_vencimento: number;
  status: "ativo" | "quitado" | "renegociado";
  renegociado_em?: string | null;
  data_quitacao: string | null;
  observacoes: string | null;
  /** Valor fixo em R$ somado por dia de atraso (0 = sem juros diário). */
  juros_diario?: number;
  /** A cada quantos dias de atraso o acréscimo é somado (1 = todo dia, 2 = a cada 2 dias, etc.). */
  juros_atraso_cada_dias?: number;
  /** Sócio dono do capital (null = dinheiro do próprio credor). */
  socio_id?: string | null;
  /** Parte da taxa mensal que vai para o sócio, em % do principal. */
  taxa_socio?: number | null;
  /** Base dos juros do contrato (null = empréstimo antigo, cálculo sobre o valor original). */
  base_juros?: "valor_original" | "saldo_devedor" | null;
  amortizacao_habilitada?: boolean;
  amortizacao_modo?: string;
  amortizacao_minimo_tipo?: string | null;
  amortizacao_minimo?: number | null;
  /** Tipo de participação do sócio (null = regra atual, % sobre o principal original). */
  tipo_participacao_socio?: string | null;
};

export type Cobranca = {
  id: string;
  emprestimo_id: string;
  mes_referencia: string;
  valor_previsto: number;
  data_vencimento: string;
  valor_pago: number | null;
  data_pagamento: string | null;
  pago_registrado_em?: string | null;
  desconto_antecipacao?: number;
  status: "pendente" | "pago" | "atrasado";
};

/** Minutos que ainda restam para desfazer um pagamento (janela de 1 hora); 0 = expirado. */
export const minutosParaDesfazer = (registradoEm: string | null | undefined, agora = Date.now()) =>
  registradoEm ? Math.max(0, Math.ceil((new Date(registradoEm).getTime() + 3600_000 - agora) / 60_000)) : 0;

export const brl = (valor: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor || 0);

export const brlCompact = (valor: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(valor || 0);

/** "2026-08-24" -> "24/08" */
export const diaMes = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
};

export const dataBR = (iso: string) => {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
};

export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
};

/** Primeiro dia do mês de uma data ISO. */
export const mesRef = (iso: string) => `${iso.slice(0, 7)}-01`;

export const mesAtual = () => mesRef(hojeISO());

export const nomeMes = (mesIso: string) => {
  const [y = "0000", m = "01"] = mesIso.split("-");
  const nomes = [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ];
  return `${nomes[Number(m) - 1]}/${y.slice(2)}`;
};

const ultimoDiaDoMes = (ano: number, mes: number) => new Date(ano, mes, 0).getDate();

/** Data de vencimento do juros de um mês de referência, respeitando meses curtos. */
export const vencimentoDoMes = (mesIso: string, dia: number) => {
  const [y = 0, m = 1] = mesIso.split("-").map(Number);
  const diaFinal = Math.min(dia, ultimoDiaDoMes(y, m));
  return `${y}-${String(m).padStart(2, "0")}-${String(diaFinal).padStart(2, "0")}`;
};

export const somaMeses = (mesIso: string, n: number) => {
  const [y = 0, m = 1] = mesIso.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  return `${ano}-${String(mes).padStart(2, "0")}-01`;
};

export const jurosMensal = (e: Pick<Emprestimo, "valor_principal" | "taxa_juros_mensal">) =>
  Math.round(Number(e.valor_principal) * (Number(e.taxa_juros_mensal) / 100) * 100) / 100;

/** Primeiro mês de referência com cobrança de juros. */
export const primeiroMes = (e: Pick<Emprestimo, "data_emprestimo" | "dia_vencimento">) => {
  const base = mesRef(e.data_emprestimo);
  const diaEmprestimo = Number(e.data_emprestimo.slice(8, 10));
  // O primeiro juros vence no mês seguinte quando o dia de vencimento já chegou (ou é o próprio dia do empréstimo).
  return e.dia_vencimento > diaEmprestimo ? base : somaMeses(base, 1);
};

/** Status derivado da cobrança com base na data atual. */
export const statusCobranca = (c: Cobranca, hoje = hojeISO()): Cobranca["status"] => {
  if (c.data_pagamento) return "pago";
  return c.data_vencimento < hoje ? "atrasado" : "pendente";
};

/** Recebido pela data de pagamento + cobranças do mês ainda não pagas, sem duplicar. */
export const resumoJurosMes = (cobrancas: Cobranca[], mes = mesAtual()) => {
  const recebido = cobrancas
    .filter((c) => c.data_pagamento?.startsWith(mes.slice(0, 7)))
    .reduce((s, c) => s + (c.valor_pago ?? 0), 0);
  const aReceber = cobrancas
    .filter((c) => c.mes_referencia === mes && statusCobranca(c) !== "pago")
    .reduce((s, c) => s + Math.max(0, c.valor_previsto - (c.valor_pago ?? 0)), 0);
  return { recebido, aReceber, total: Math.round((recebido + aReceber) * 100) / 100 };
};

export const rotuloStatus: Record<Cobranca["status"], string> = {
  pendente: "Pendente",
  pago: "Pago",
  atrasado: "Atrasado",
};

/**
 * Mês até o qual um empréstimo ativo deve ter cobrança: o mês do próximo
 * vencimento. Se a cobrança desse mês já foi paga (pagamento antecipado),
 * avança para o vencimento seguinte, para que exista sempre uma cobrança em aberto.
 */
export const mesLimiteCobranca = (
  e: Pick<Emprestimo, "dia_vencimento">,
  cobrancasDoEmprestimo: Cobranca[] = [],
  hoje = hojeISO(),
) => {
  const mes = mesRef(hoje);
  let limite = vencimentoDoMes(mes, e.dia_vencimento) < hoje ? somaMeses(mes, 1) : mes;
  const paga = (m: string) =>
    cobrancasDoEmprestimo.some((c) => c.mes_referencia === m && !!c.data_pagamento);
  for (let i = 0; i < 12 && paga(limite); i++) limite = somaMeses(limite, 1);
  return limite;
};

/** Meses de referência que um empréstimo ativo já deveria ter cobrado. */
export const mesesDevidos = (e: Emprestimo, ate = mesAtual()) => {
  const meses: string[] = [];
  let m = primeiroMes(e);
  const limite = e.status === "quitado" && e.data_quitacao ? mesRef(e.data_quitacao) : ate;
  while (m <= limite) {
    meses.push(m);
    m = somaMeses(m, 1);
  }
  return meses;
};

/** Dias corridos de atraso de uma cobrança não paga (0 se em dia ou paga). */
export const diasDeAtraso = (c: Cobranca, hoje = hojeISO()) => {
  if (statusCobranca(c, hoje) !== "atrasado") return 0;
  const ms = Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${c.data_vencimento}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86400000));
};

/** Quantos blocos completos de atraso já venceram (ex.: 5 dias com bloco de 2 = 2 blocos). */
export const blocosDeAtraso = (dias: number, cadaDias = 1) =>
  dias > 0 ? Math.floor(dias / Math.max(1, Math.floor(Number(cadaDias) || 1))) : 0;

/** Valor a cobrar hoje: juros do mês + acréscimo × blocos completos de dias de atraso. */
export const valorComAtraso = (c: Cobranca, jurosDiario = 0, hoje = hojeISO(), cadaDias = 1) => {
  const blocos = blocosDeAtraso(diasDeAtraso(c, hoje), cadaDias);
  return Math.round((c.valor_previsto + blocos * (Number(jurosDiario) || 0)) * 100) / 100;
};

/** Abatimento: soma ao já pago; só fecha a cobrança quando cobre juros + atraso devidos. */
export const aplicarAbatimento = (jaPago: number, valor: number, devido: number) => {
  const total = Math.round(((Number(jaPago) || 0) + valor) * 100) / 100;
  return { total, quitada: total >= devido, falta: Math.max(0, Math.round((devido - total) * 100) / 100) };
};

/** Texto curto da regra de atraso: "R$ 20,00 por dia" ou "R$ 50,00 a cada 2 dias". */
export const textoAtraso = (valor = 0, cadaDias = 1) => {
  const v = Number(valor) || 0;
  if (v <= 0) return "Não cobra";
  const n = Math.max(1, Math.floor(Number(cadaDias) || 1));
  return n === 1 ? `${brl(v)} por dia` : `${brl(v)} a cada ${n} dias`;
};

/**
 * Divide o juros do mês entre sócio e credor. Ex.: R$ 1.000 a 30% com sócio a 10%
 * -> sócio R$ 100, credor R$ 200. Sem sócio, tudo fica com o credor.
 */
export const divisaoJuros = (e: EmprestimoDivisao, amortizacoes: Amortizacao[] = [], mes?: string) =>
  divisaoDoPeriodo(e, amortizacoes, mes);

/** Cenário recorrente: todos os contratos ativos pagam um juros mensal, sem atraso ou quitação. */
export const previsaoMensal = (emprestimos: Emprestimo[], amortizacoes: Amortizacao[] = [], mes = somaMeses(mesAtual(), 1)) => {
  const itens = emprestimos
    .filter((e) => e.status === "ativo")
    .map((emprestimo) => ({ emprestimo, ...divisaoJuros(emprestimo, amortizacoes, mes) }))
    .sort((a, b) => a.emprestimo.dia_vencimento - b.emprestimo.dia_vencimento);
  const centavos = (campo: "total" | "credor" | "socio") =>
    itens.reduce((s, item) => s + Math.round(item[campo] * 100), 0) / 100;
  return { itens, total: centavos("total"), credor: centavos("credor"), socio: centavos("socio") };
};

/** Incentivo só existe com antecedência mínima e nunca cobre toda a cobrança. */
export const descontoAntecipacao = (cliente: Pick<Cliente, "antecipacao_ativa" | "antecipacao_dias" | "antecipacao_desconto"> | undefined, cobranca: Cobranca, data = hojeISO()) => {
  const dias = Math.round((Date.parse(`${cobranca.data_vencimento}T12:00:00Z`) - Date.parse(`${data}T12:00:00Z`)) / 86400000);
  const desconto = Number(cliente?.antecipacao_desconto ?? 5);
  return cliente?.antecipacao_ativa && !cobranca.data_pagamento && dias >= (cliente.antecipacao_dias ?? 7) && desconto > 0 && desconto < cobranca.valor_previsto - (cobranca.valor_pago ?? 0) ? desconto : 0;
};
