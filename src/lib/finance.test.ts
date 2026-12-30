import { describe, expect, it } from "vitest";

import {
  divisaoJuros,
  mesLimiteCobranca,
  mesesDevidos,
  primeiroMes,
  previsaoMensal,
  resumoJurosMes,
  vencimentoDoMes,
  type Cobranca,
  type Emprestimo,
} from "./finance";

const emprestimo = (p: Partial<Emprestimo> = {}): Emprestimo => ({
  id: "e1",
  cliente_id: "c1",
  valor_principal: 1000,
  taxa_juros_mensal: 30,
  data_emprestimo: "2026-11-09",
  dia_vencimento: 9,
  status: "ativo",
  data_quitacao: null,
  observacoes: null,
  ...p,
});

const cobranca = (p: Partial<Cobranca> = {}): Cobranca => ({
  id: "c1",
  emprestimo_id: "e1",
  mes_referencia: "2026-12-01",
  valor_previsto: 300,
  data_vencimento: "2026-12-09",
  valor_pago: null,
  data_pagamento: null,
  status: "pendente",
  ...p,
});

describe("cobranças mensais de juros", () => {
  it("total do mês soma recebido e a receber sem contar duas vezes a cobrança paga", () => {
    const cobs = [
      cobranca({ id: "paga", valor_pago: 320, data_pagamento: "2026-12-10", status: "pago" }),
      cobranca({ id: "aberta" }),
      cobranca({ id: "atrasada", mes_referencia: "2026-11-01", data_vencimento: "2026-11-09" }),
      cobranca({ id: "futura", mes_referencia: "2027-01-01", data_vencimento: "2027-01-09" }),
    ];
    expect(resumoJurosMes(cobs, "2026-12-01")).toEqual({ recebido: 320, aReceber: 300, total: 620 });
  });

  it("inclui juros de outro mês recebidos neste mês, mas não pagamentos de outro mês", () => {
    const cobs = [
      cobranca({ mes_referencia: "2026-11-01", valor_pago: 300, data_pagamento: "2026-12-02" }),
      cobranca({ id: "antecipada", valor_pago: 300, data_pagamento: "2026-11-30" }),
    ];
    expect(resumoJurosMes(cobs, "2026-12-01")).toEqual({ recebido: 300, aReceber: 0, total: 300 });
  });

  it("primeiro juros vence no dia 9 do mês seguinte quando o empréstimo é feito no dia 9", () => {
    const e = emprestimo({ data_emprestimo: "2026-11-09", dia_vencimento: 9 });
    expect(primeiroMes(e)).toBe("2026-12-01");
    expect(vencimentoDoMes("2026-12-01", 9)).toBe("2026-12-09");
  });

  it("cria a cobrança do próximo vencimento antes de ele chegar", () => {
    const e = emprestimo({ data_emprestimo: "2026-11-09", dia_vencimento: 9 });
    const limite = mesLimiteCobranca(e, [], "2026-11-10");
    expect(limite).toBe("2026-12-01");
    expect(mesesDevidos(e, limite)).toEqual(["2026-12-01"]);
  });

  it("não cobra no mês da liberação mesmo com vencimento ainda por chegar", () => {
    const e = emprestimo({ data_emprestimo: "2026-11-09", dia_vencimento: 20 });
    const limite = mesLimiteCobranca(e, [], "2026-11-10");
    expect(limite).toBe("2026-12-01");
    expect(mesesDevidos(e, limite)).toEqual(["2026-12-01"]);
  });

  it("Erivelto: liberação 21/12 e dia 27 gera somente 27/01", () => {
    const e = emprestimo({ data_emprestimo: "2026-12-21", dia_vencimento: 27 });
    expect(mesesDevidos(e, mesLimiteCobranca(e, [], "2026-12-30"))).toEqual(["2027-01-01"]);
    expect(vencimentoDoMes(primeiroMes(e), 27)).toBe("2027-01-27");
  });

  it("dia 31 respeita fevereiro curto no mês seguinte", () => {
    const e = emprestimo({ data_emprestimo: "2027-01-01", dia_vencimento: 31 });
    expect(vencimentoDoMes(primeiroMes(e), 31)).toBe("2027-02-28");
  });

  it("ao pagar o juros do mês, já deixa a cobrança do mês seguinte em aberto", () => {
    const e = emprestimo({ data_emprestimo: "2026-11-09", dia_vencimento: 9 });
    const pagas = [
      cobranca({ mes_referencia: "2026-12-01", data_pagamento: "2026-11-10", status: "pago" }),
    ];
    const limite = mesLimiteCobranca(e, pagas, "2026-11-10");
    expect(limite).toBe("2027-01-01");
    expect(mesesDevidos(e, limite)).toEqual(["2026-12-01", "2027-01-01"]);
  });

  it("empréstimo quitado não gera cobrança depois da quitação", () => {
    const e = emprestimo({
      data_emprestimo: "2026-08-24",
      dia_vencimento: 9,
      status: "quitado",
      data_quitacao: "2026-10-15",
    });
    expect(mesesDevidos(e, mesLimiteCobranca(e, [], "2026-11-10"))).toEqual([
      "2026-09-01",
      "2026-10-01",
    ]);
  });
});

import { valorComAtraso as _vca } from "./finance";
describe("juros diário por atraso", () => {
  const c = { id: "x", emprestimo_id: "e", mes_referencia: "2026-12-01", valor_previsto: 300, data_vencimento: "2026-12-09", valor_pago: null, data_pagamento: null, status: "pendente" as const };
  it("soma R$20 por dia: 3 dias de atraso = 360", () => expect(_vca(c, 20, "2026-12-12")).toBe(360));
  it("sem atraso não soma", () => expect(_vca(c, 20, "2026-12-09")).toBe(300));
  it("sem juros diário fica o valor do mês", () => expect(_vca(c, 0, "2026-12-20")).toBe(300));
  it("a cada 2 dias soma R$50: 1 dia = 300, 2 dias = 350, 3 dias = 350, 4 dias = 400", () => {
    expect(_vca(c, 50, "2026-12-10", 2)).toBe(300);
    expect(_vca(c, 50, "2026-12-11", 2)).toBe(350);
    expect(_vca(c, 50, "2026-12-12", 2)).toBe(350);
    expect(_vca(c, 50, "2026-12-13", 2)).toBe(400);
  });
});

describe("divisaoJuros", () => {
  it("R$ 1.000 a 30% com sócio a 10%: sócio 100, credor 200", () => {
    expect(divisaoJuros({ valor_principal: 1000, taxa_juros_mensal: 30, socio_id: "s", taxa_socio: 10 })).toEqual({ total: 300, socio: 100, credor: 200 });
  });
  it("sem sócio tudo fica com o credor", () => {
    expect(divisaoJuros({ valor_principal: 1000, taxa_juros_mensal: 30, socio_id: null, taxa_socio: 10 })).toEqual({ total: 300, socio: 0, credor: 300 });
  });
  it("parte do sócio nunca passa da taxa total", () => {
    expect(divisaoJuros({ valor_principal: 1000, taxa_juros_mensal: 30, socio_id: "s", taxa_socio: 50 }).socio).toBe(300);
  });
});

describe("previsão mensal com todos pagando", () => {
  it("R$ 1.000 a 30% com sócio a 10% prevê 300 no total, 200 seus e 100 do sócio", () => {
    const p = previsaoMensal([emprestimo({ socio_id: "s", taxa_socio: 10 })]);
    expect({ total: p.total, credor: p.credor, socio: p.socio }).toEqual({ total: 300, credor: 200, socio: 100 });
  });
  it("soma uma mensalidade por contrato ativo e não inclui empréstimo quitado", () => {
    const p = previsaoMensal([
      emprestimo({ juros_diario: 20 }),
      emprestimo({ id: "e2", valor_principal: 2000, taxa_juros_mensal: 10 }),
      emprestimo({ id: "e3", status: "quitado", data_quitacao: "2026-11-12" }),
    ]);
    expect(p.total).toBe(500);
    expect(p.credor).toBe(500);
    expect(p.itens).toHaveLength(2);
  });
  it("sem contratos ativos a previsão é zero", () => {
    expect(previsaoMensal([])).toEqual({ itens: [], total: 0, credor: 0, socio: 0 });
  });
});

import { aplicarAbatimento } from "./finance";
describe("abatimento parcial de juros", () => {
  it("valor menor mantém aberta e acumula", () => {
    expect(aplicarAbatimento(0, 200, 500)).toEqual({ total: 200, quitada: false, falta: 300 });
    expect(aplicarAbatimento(200, 300, 500)).toEqual({ total: 500, quitada: true, falta: 0 });
  });
});

import { minutosParaDesfazer } from "./finance";
describe("janela de 1 hora para desfazer pagamento", () => {
  const t = Date.parse("2026-12-10T12:00:00Z");
  it("dentro de 1h permite, depois bloqueia", () => {
    expect(minutosParaDesfazer("2026-12-10T11:30:00Z", t)).toBe(30);
    expect(minutosParaDesfazer("2026-12-10T10:59:00Z", t)).toBe(0);
    expect(minutosParaDesfazer(null, t)).toBe(0);
  });
});

import { descontoAntecipacao } from "./finance";
describe("desconto por cliente", () => {
  const cli = { antecipacao_ativa: true, antecipacao_desconto: 5 };
  it("padrão 7 dias: 7 ou mais recebe 5, 1 ou 6 não", () => {
    expect(descontoAntecipacao(cli, cobranca(), "2026-12-02")).toBe(5);
    expect(descontoAntecipacao(cli, cobranca(), "2026-12-01")).toBe(5);
    expect(descontoAntecipacao(cli, cobranca(), "2026-12-03")).toBe(0);
    expect(descontoAntecipacao(cli, cobranca(), "2026-12-08")).toBe(0);
  });
  it("respeita valor e dias individuais", () => expect(descontoAntecipacao({ ...cli, antecipacao_dias: 10, antecipacao_desconto: 12.5 }, cobranca(), "2026-11-29")).toBe(12.5));
  it("desligado, pago, atraso ou desconto que cobre tudo não aplica", () => {
    expect(descontoAntecipacao({ ...cli, antecipacao_ativa: false }, cobranca(), "2026-12-02")).toBe(0);
    expect(descontoAntecipacao(cli, cobranca({ data_pagamento: "2026-12-01" }), "2026-12-02")).toBe(0);
    expect(descontoAntecipacao(cli, cobranca(), "2026-12-10")).toBe(0);
    expect(descontoAntecipacao({ ...cli, antecipacao_desconto: 300 }, cobranca(), "2026-12-02")).toBe(0);
  });
  it("não oferece desconto maior que o restante de um abatimento", () => expect(descontoAntecipacao(cli, cobranca({ valor_pago: 297 }), "2026-12-02")).toBe(0));
  it("95 recebidos + 5 desconto fecha 100; parcial segue aberto", () => {
    expect(aplicarAbatimento(0, 95, 100-5)).toEqual({ total: 95, quitada: true, falta: 0 });
    expect(aplicarAbatimento(0, 90, 100-5)).toEqual({ total: 90, quitada: false, falta: 5 });
  });
});
