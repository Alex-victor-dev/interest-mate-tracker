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