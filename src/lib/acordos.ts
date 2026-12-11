import { z } from "zod";
import { mesRef, somaMeses, vencimentoDoMes } from "./finance";

export const simulacaoSchema = z.object({
  montante: z.number().finite().positive().max(999999999),
  taxa: z.number().finite().min(0).max(100),
  quantidade: z.number().int().min(1).max(120),
  primeiro: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
    const d = new Date(`${v}T12:00:00Z`);
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Informe uma data válida."),
}).refine((v) => Math.round(v.montante * 100) >= v.quantidade, "O montante é insuficiente para esse prazo.");

export const criarAcordoSchema = z.object({
  emprestimo: z.string().uuid(), montante: z.number().positive().finite(),
  taxa: z.number().min(0).max(100).finite(), quantidade: z.number().int().min(1).max(120),
  primeiro: z.string(), motivo: z.string().trim().min(3).max(1000), chave: z.string().uuid(),
  principalEsperado: z.number().min(0).finite(), jurosEsperados: z.number().min(0).finite(),
  conferido: z.literal(true),
}).superRefine((v, ctx) => {
  const r = simulacaoSchema.safeParse(v);
  if (!r.success) for (const issue of r.error.issues) ctx.addIssue(issue);
  if (Math.round(v.montante * 100) > Math.round((v.principalEsperado + v.jurosEsperados) * 100))
    ctx.addIssue({ code: "custom", path: ["montante"], message: "O acordo não pode exceder a dívida atual conferida." });
});

/** Valores individuais conferidos antes de reunir contratos. */
export const origemAcordoSchema = z.object({
  emprestimo: z.string().uuid(),
  principalEsperado: z.number().finite().min(0),
  jurosEsperados: z.number().finite().min(0),
  socioEsperado: z.string().uuid().optional(),
  taxaSocio: z.number().finite().min(0).max(100).optional(),
});

export function somarOrigens(origens: z.infer<typeof origemAcordoSchema>[]) {
  const principal = origens.reduce((s, o) => s + Math.round(o.principalEsperado * 100), 0) / 100;
  const juros = origens.reduce((s, o) => s + Math.round(o.jurosEsperados * 100), 0) / 100;
  return { principal, juros };
}

export const criarAcordoAgrupadoSchema = z.object({
  origens: z.array(origemAcordoSchema).min(1).max(20).refine(
    os => new Set(os.map(o => o.emprestimo)).size === os.length,
    "Não repita empréstimos no acordo.",
  ),
  montante: z.number().positive().finite(), taxa: z.number().min(0).max(100).finite(),
  quantidade: z.number().int().min(1).max(120), primeiro: z.string(),
  motivo: z.string().trim().min(3).max(1000), chave: z.string().uuid(), conferido: z.literal(true),
}).superRefine((v, ctx) => {
  const { principal, juros } = somarOrigens(v.origens);
  for (const o of v.origens) {
    if (o.socioEsperado ? o.taxaSocio === undefined || o.taxaSocio > v.taxa : o.taxaSocio !== undefined)
      ctx.addIssue({ code: "custom", message: "Defina a taxa de cada sócio entre zero e a taxa do acordo." });
  }
  const r = criarAcordoSchema.safeParse({ ...v, emprestimo: v.origens[0]?.emprestimo, principalEsperado: principal, jurosEsperados: juros });
  if (!r.success) for (const issue of r.error.issues) ctx.addIssue(issue);
});

/** SAC em centavos; o eventual resíduo de divisão fica na última amortização. */
export function simularAcordo(input: z.input<typeof simulacaoSchema>) {
  const d = simulacaoSchema.parse(input);
  let saldo = Math.round(d.montante * 100);
  const amort = Math.floor(saldo / d.quantidade);
  return Array.from({ length: d.quantidade }, (_, i) => {
    const amortizacao = i === d.quantidade - 1 ? saldo : amort;
    const juros = Math.round(saldo * d.taxa / 100);
    const linha = {
      numero: i + 1, vencimento: vencimentoDoMes(somaMeses(mesRef(d.primeiro), i), Number(d.primeiro.slice(8))),
      saldoInicial: saldo / 100, amortizacao: amortizacao / 100, juros: juros / 100,
      total: (amortizacao + juros) / 100, saldoFinal: (saldo - amortizacao) / 100,
    };
    saldo -= amortizacao;
    return linha;
  });
}

/** Recebimentos parciais ficam na mesma parcela; juros primeiro, sem amortização fictícia. */
export function resumoParcela(p: { amortizacao: number; juros: number; valor_pago: number }) {
  const total = Math.round((p.amortizacao + p.juros) * 100) / 100;
  const restante = Math.max(0, Math.round((total - p.valor_pago) * 100) / 100);
  const principalPago = Math.max(0, Math.min(p.amortizacao, Math.round((p.valor_pago - p.juros) * 100) / 100));
  return { total, restante, principalPago, quitada: restante === 0 };
}

/** Allocate the negotiated principal only; cumulative rounding preserves every cent. */
export function capitaisDoAcordo(montante: number, origens: z.infer<typeof origemAcordoSchema>[]) {
  const total = somarOrigens(origens).principal;
  const capital = Math.round(Math.min(montante, total) * 100);
  let acumulado = 0, anterior = 0;
  return [...origens].sort((a,b) => a.emprestimo.localeCompare(b.emprestimo)).map(o => {
    acumulado += Math.round(o.principalEsperado * 100);
    const proximo = total > 0 ? Math.round(capital * acumulado / Math.round(total * 100)) : 0;
    const valor = (proximo - anterior) / 100;
    anterior = proximo;
    return { ...o, capital: valor };
  });
}

export type CapitalAcordo = { emprestimo_id: string; socio_id: string | null; taxa_socio: number | null; capital_socio: number | null };
/** A confirmed receipt is not an automatic transfer. Interest releases only after full period interest. */
export function divisaoParcelaAcordo(montante: number, p: { saldo_inicial: number; amortizacao: number; juros: number; valor_pago: number }, origens: CapitalAcordo[]) {
  const total = Math.round(montante * 100);
  const antes = total - Math.round(p.saldo_inicial * 100);
  const amort = Math.round(p.amortizacao * 100);
  const pago = Math.round(resumoParcela(p).principalPago * 100);
  let acumulado = 0, jurosDisponiveis = Math.round(p.juros * 100);
  const participantes = origens.filter(o => o.socio_id && o.capital_socio !== null).sort((a,b) => a.emprestimo_id.localeCompare(b.emprestimo_id));
  return participantes.map(o => {
    const capital = Math.round((o.capital_socio ?? 0) * 100);
    const fim = acumulado + capital;
    const parcelaCapital = (valor: number) => Math.round(valor * fim / total) - Math.round(valor * acumulado / total);
    const devolvidoAntes = parcelaCapital(antes);
    const previsto = parcelaCapital(antes + amort) - devolvidoAntes;
    const recebido = parcelaCapital(antes + pago) - devolvidoAntes;
    const saldo = capital - devolvidoAntes;
    const juros = Math.min(jurosDisponiveis, Math.round(saldo * (o.taxa_socio ?? 0) / 100));
    jurosDisponiveis -= juros;
    acumulado = fim;
    const jurosRecebidos = Math.round(p.valor_pago * 100) >= Math.round(p.juros * 100) ? juros : 0;
    return { ...o, saldoInicial: saldo / 100, capitalPrevisto: previsto / 100, capitalRecebido: recebido / 100, jurosPrevistos: juros / 100, jurosRecebidos: jurosRecebidos / 100, saldoRestante: (saldo - recebido) / 100, repasse: (recebido + jurosRecebidos) / 100 };
  });
}