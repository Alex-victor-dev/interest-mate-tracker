import { describe, expect, it } from "vitest";

import { exemploBaseJuros, jurosDoPeriodo, saldoDevedor, textoBaseJuros, type Amortizacao } from "./baseJuros";

const emp = { id: "e1", valor_principal: 5000, taxa_juros_mensal: 10 };
const amort: Amortizacao[] = [{ emprestimo_id: "e1", valor: 4000, mes_referencia: "2026-10-01" }];

describe("base de cálculo dos juros", () => {
  it("caso de conferência: R$5.000 a 10% com R$4.000 amortizados", () => {
    expect(saldoDevedor(emp, amort)).toBe(1000);
    expect(jurosDoPeriodo({ ...emp, base_juros: "valor_original" }, amort, "2026-11-01")).toBe(500);
    expect(jurosDoPeriodo({ ...emp, base_juros: "saldo_devedor" }, amort, "2026-11-01")).toBe(100);
  });
  it("amortização não muda o juros do próprio período nem dos anteriores", () => {
    expect(jurosDoPeriodo({ ...emp, base_juros: "saldo_devedor" }, amort, "2026-10-01")).toBe(500);
    expect(jurosDoPeriodo({ ...emp, base_juros: "saldo_devedor" }, amort, "2026-09-01")).toBe(500);
  });
  it("estorno desfaz a amortização", () => {
    const comEstorno = [...amort, { emprestimo_id: "e1", valor: -4000, mes_referencia: "2026-10-01" }];
    expect(saldoDevedor(emp, comEstorno)).toBe(5000);
    expect(jurosDoPeriodo({ ...emp, base_juros: "saldo_devedor" }, comEstorno, "2026-11-01")).toBe(500);
  });
  it("empréstimo sem base continua no cálculo atual", () => {
    expect(jurosDoPeriodo({ ...emp, base_juros: null }, amort, "2026-11-01")).toBe(500);
  });
  it("amortização de outro empréstimo não conta", () => {
    expect(saldoDevedor({ ...emp, id: "e2" }, amort)).toBe(5000);
  });
  it("exemplo do contrato usa os valores do empréstimo", () => {
    expect(exemploBaseJuros(5000, 10)).toEqual({ amortizado: 4000, restante: 1000, jurosOriginal: 500, jurosSaldo: 100 });
    expect(textoBaseJuros("saldo_devedor", 5000, 10).replace(/\s/g, " ")).toContain("R$ 100,00");
    expect(textoBaseJuros("valor_original", 5000, 10).replace(/\s/g, " ")).toContain("R$ 500,00");
  });
});
