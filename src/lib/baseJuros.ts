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
  e: { id: string; valor_principal: number },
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
  e: { id: string; valor_principal: number; taxa_juros_mensal: number; base_juros?: string | null },
  amortizacoes: Amortizacao[],
  mes?: string,
) {
  const base = e.base_juros === "saldo_devedor" ? saldoDevedor(e, amortizacoes, mes) : Number(e.valor_principal);
  return cent(base * (Number(e.taxa_juros_mensal) / 100));
}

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
