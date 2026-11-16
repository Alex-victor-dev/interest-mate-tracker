/** Base de cálculo dos juros escolhida por empréstimo antes da assinatura. */
export type BaseJuros = "valor_original" | "saldo_devedor";

export const rotuloBaseJuros: Record<BaseJuros, string> = {
  valor_original: "Valor original do empréstimo",
  saldo_devedor: "Saldo devedor após amortizações",
};

/** Parte de principal do histórico (estornos vêm com valor negativo). */
export type Amortizacao = { emprestimo_id: string; valor: number; mes_referencia: string | null };

const cent = (v: number) => Math.round(v * 100) / 100;

/**
 * Principal restante: original menos amortizações confirmadas (estornos desfazem).
 * Com `antesDoMes`, conta só amortizações de cobranças de meses anteriores,
 * para que a amortização afete apenas os períodos seguintes.
 */
export function saldoDevedor(
  e: { id?: string; valor_principal: number },
  amortizacoes: Amortizacao[],
  antesDoMes?: string,
) {
  const amortizado = amortizacoes
    .filter((a) => a.emprestimo_id === e.id)
    .filter((a) => !antesDoMes || (a.mes_referencia !== null && a.mes_referencia < antesDoMes))
    .reduce((s, a) => s + Number(a.valor), 0);
  return Math.max(0, cent(Number(e.valor_principal) - amortizado));
}

/** Juros de um período conforme a base do contrato. Sem base (empréstimo antigo) = cálculo atual. */
export function jurosDoPeriodo(
  e: { id?: string; valor_principal: number; taxa_juros_mensal: number; base_juros?: string | null },
  amortizacoes: Amortizacao[],
  mes?: string,
) {
  const base = e.base_juros === "saldo_devedor" ? saldoDevedor(e, amortizacoes, mes) : Number(e.valor_principal);
  return cent(base * (Number(e.taxa_juros_mensal) / 100));
}

export type EmprestimoDivisao = {
  id?: string;
  valor_principal: number;
  taxa_juros_mensal: number;
  base_juros?: string | null;
  socio_id?: string | null;
  taxa_socio?: number | null;
  tipo_participacao_socio?: string | null;
};

/**
 * Divide os juros do período entre sócio e credor, respeitando a base do contrato
 * e o tipo de participação registrado. Sem tipo (empréstimos atuais) = regra atual:
 * % ao mês sobre o principal original. Juros por atraso nunca entram aqui (só do credor).
 */
export function divisaoDoPeriodo(e: EmprestimoDivisao, amortizacoes: Amortizacao[] = [], mes?: string) {
  const total = jurosDoPeriodo(e, amortizacoes, mes);
  if (!e.socio_id) return { total, socio: 0, credor: total };
  const taxa = Math.max(Number(e.taxa_socio) || 0, 0);
  const limitada = Math.min(taxa, Number(e.taxa_juros_mensal));
  let socio: number;
  if (e.tipo_participacao_socio === "juros_periodo") socio = total * (Math.min(taxa, 100) / 100);
  else if (e.tipo_participacao_socio === "saldo_devedor") socio = saldoDevedor(e, amortizacoes, mes) * (limitada / 100);
  else socio = Number(e.valor_principal) * (limitada / 100);
  socio = Math.min(cent(socio), total);
  return { total, socio, credor: cent(total - socio) };
}

/** Parte do sócio só é liberada quando os juros do período foram pagos por inteiro. */
export const jurosPeriodoPagosPorInteiro = (c: { data_pagamento: string | null; valor_pago: number | null; valor_previsto: number }) =>
  !!c.data_pagamento && Number(c.valor_pago ?? 0) >= Number(c.valor_previsto);

/** Opções ao cadastrar contrato importado ou repasse; "nao_definida" grava NULL (cálculo atual). */
export type EscolhaBase = BaseJuros | "nao_definida";
export const opcoesBaseContrato: { valor: EscolhaBase; rotulo: string }[] = [
  { valor: "valor_original", rotulo: rotuloBaseJuros.valor_original },
  { valor: "saldo_devedor", rotulo: rotuloBaseJuros.saldo_devedor },
  { valor: "nao_definida", rotulo: "Não definida no contrato (mantém o cálculo atual)" },
];
export const baseDaEscolha = (v: EscolhaBase): BaseJuros | null => (v === "nao_definida" ? null : v);

/** Exemplo do contrato: amortização hipotética de 80% do principal. */
export function exemploBaseJuros(valor: number, taxa: number, amortizado = cent(valor * 0.8)) {
  const restante = cent(valor - amortizado);
  return {
    amortizado,
    restante,
    jurosOriginal: cent(valor * (taxa / 100)),
    jurosSaldo: cent(restante * (taxa / 100)),
  };
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Texto mostrado ao cliente e no PDF. */
export function textoBaseJuros(base: BaseJuros, valor: number, taxa: number) {
  const ex = exemploBaseJuros(valor, taxa);
  const juros = base === "saldo_devedor" ? ex.jurosSaldo : ex.jurosOriginal;
  const regra =
    base === "saldo_devedor"
      ? "os juros de cada período são calculados sobre o principal que ainda resta após as amortizações confirmadas; a amortização só reduz os juros dos períodos seguintes"
      : "os juros de cada período são calculados sobre o valor original do empréstimo, mesmo após amortizações";
  return `Base de cálculo dos juros: ${rotuloBaseJuros[base]} - ${regra}. Exemplo: com ${brl(valor)} a ${taxa.toLocaleString("pt-BR")}% ao mês, se forem amortizados ${brl(ex.amortizado)}, restam ${brl(ex.restante)} de principal e os juros do período seguinte serão ${brl(juros)}.`;
}
