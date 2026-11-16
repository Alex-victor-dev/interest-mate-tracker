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

import { divisaoDoPeriodo, jurosPeriodoPagosPorInteiro } from "./baseJuros";
import { previsaoMensal } from "./finance";

describe("divisão com o sócio por base e participação", () => {
  const socio = { id: "e1", valor_principal: 1000, taxa_juros_mensal: 30, socio_id: "s1", taxa_socio: 10 };
  it("empréstimo atual sem base nem tipo mantém a regra atual (100 sócio / 200 credor)", () => {
    expect(divisaoDoPeriodo(socio)).toEqual({ total: 300, socio: 100, credor: 200 });
  });
  it("saldo devedor com participação sem tipo: % sobre o principal original, limitado aos juros", () => {
    const am = [{ emprestimo_id: "e1", valor: 900, mes_referencia: "2026-10-01" }];
    expect(divisaoDoPeriodo({ ...socio, base_juros: "saldo_devedor" }, am, "2026-11-01")).toEqual({ total: 30, socio: 30, credor: 0 });
  });
  it("participação sobre o saldo devedor acompanha as amortizações", () => {
    const am = [{ emprestimo_id: "e1", valor: 500, mes_referencia: "2026-10-01" }];
    expect(divisaoDoPeriodo({ ...socio, base_juros: "saldo_devedor", tipo_participacao_socio: "saldo_devedor" }, am, "2026-11-01")).toEqual({ total: 150, socio: 50, credor: 100 });
  });
  it("participação sobre os juros do período: 40% de 300 = 120", () => {
    expect(divisaoDoPeriodo({ ...socio, taxa_socio: 40, tipo_participacao_socio: "juros_periodo" })).toEqual({ total: 300, socio: 120, credor: 180 });
  });
  it("parte do sócio só liberada com juros pagos por inteiro", () => {
    expect(jurosPeriodoPagosPorInteiro({ data_pagamento: "2026-11-10", valor_pago: 600, valor_previsto: 1000 })).toBe(false);
    expect(jurosPeriodoPagosPorInteiro({ data_pagamento: "2026-11-10", valor_pago: 1000, valor_previsto: 1000 })).toBe(true);
    expect(jurosPeriodoPagosPorInteiro({ data_pagamento: null, valor_pago: null, valor_previsto: 1000 })).toBe(false);
  });
  it("previsão usa a base do contrato: 5.000 a 10% com 4.000 amortizados = 100 pelo saldo", () => {
    const e = { id: "e1", cliente_id: "c", valor_principal: 5000, taxa_juros_mensal: 10, data_emprestimo: "2026-01-01", dia_vencimento: 10, status: "ativo" as const, data_quitacao: null, observacoes: null };
    const am = [{ emprestimo_id: "e1", valor: 4000, mes_referencia: "2026-10-01" }];
    expect(previsaoMensal([{ ...e, base_juros: "saldo_devedor" }], am, "2026-11-01").total).toBe(100);
    expect(previsaoMensal([{ ...e, base_juros: "valor_original" }], am, "2026-11-01").total).toBe(500);
    expect(previsaoMensal([{ ...e, base_juros: null }], am, "2026-11-01").total).toBe(500);
  });
});
