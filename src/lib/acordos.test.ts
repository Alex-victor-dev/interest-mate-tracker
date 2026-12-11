import { describe, expect, it } from "vitest";
import { criarAcordoAgrupadoSchema, criarAcordoSchema, somarOrigens, resumoParcela, simularAcordo } from "./acordos";

describe("acordos SAC", () => {
  const origens = [
    { emprestimo: "11111111-1111-4111-8111-111111111111", principalEsperado: 5000, jurosEsperados: 620 },
    { emprestimo: "22222222-2222-4222-8222-222222222222", principalEsperado: 2200, jurosEsperados: 0 },
  ];
  it("soma apenas os contratos selecionados, com centavos e juros restantes", () => {
    expect(somarOrigens(origens)).toEqual({ principal: 7200, juros: 620 });
    expect(somarOrigens([origens[0]!])).toEqual({ principal: 5000, juros: 620 });
    expect(somarOrigens([{...origens[0]!,principalEsperado:0.1},{...origens[1]!,principalEsperado:0.2}]).principal).toBe(0.3);
  });
  it("reúne dois contratos num único SAC e impede duplicidade ou montante acima da dívida", () => {
    const d = {origens,montante:7200,taxa:20,quantidade:6,primeiro:"2027-01-01",motivo:"Acordo dos dois contratos",chave:"33333333-3333-4333-8333-333333333333",conferido:true};
    expect(criarAcordoAgrupadoSchema.safeParse(d).success).toBe(true);
    expect(simularAcordo(d)[0]?.total).toBe(2640);
    expect(criarAcordoAgrupadoSchema.safeParse({...d,origens:[origens[0],origens[0]]}).success).toBe(false);
    expect(criarAcordoAgrupadoSchema.safeParse({...d,montante:7820.01}).success).toBe(false);
    expect(criarAcordoAgrupadoSchema.safeParse({...d,conferido:false}).success).toBe(false);
  });
  for (const [n, amort, primeira, ultima, juros] of [[6,1200,2640,1440,5040],[8,900,2340,1080,6480],[10,720,2160,864,7920],[12,600,2040,720,9360]]) {
    it(`simula 7200 a 20% em ${n} parcelas`, () => {
      const l = simularAcordo({ montante: 7200, taxa: 20, quantidade: n!, primeiro: "2027-01-31" });
      expect(l[0]).toMatchObject({ amortizacao: amort, total: primeira, saldoInicial: 7200 });
      expect(l.at(-1)).toMatchObject({ total: ultima, saldoFinal: 0 });
      expect(l.reduce((s,p)=>s+p.juros,0)).toBe(juros);
      expect(l.reduce((s,p)=>s+p.amortizacao,0)).toBe(7200);
    });
  }
  it("juros diminuem sobre saldo e mantém dia em meses curtos", () => {
    const l = simularAcordo({ montante: 7200, taxa: 20, quantidade: 6, primeiro: "2027-01-31" });
    expect(l[1]).toMatchObject({ saldoInicial: 6000, juros: 1200, vencimento: "2027-02-28" });
    expect(l[2]?.vencimento).toBe("2027-03-31");
  });
  it("centavos remanescentes não deixam dívida ao final", () => {
    const l = simularAcordo({ montante: 100, taxa: 0, quantidade: 3, primeiro: "2027-01-01" });
    expect(l.map(p=>p.amortizacao)).toEqual([33.33,33.33,33.34]);
    expect(l.at(-1)?.saldoFinal).toBe(0);
  });
  it("não fecha parcela com recebimento parcial e não abate principal antes dos juros", () => {
    expect(resumoParcela({amortizacao:1200,juros:1440,valor_pago:230})).toEqual({total:2640,restante:2410,principalPago:0,quitada:false});
    expect(resumoParcela({amortizacao:1200,juros:1440,valor_pago:2000}).principalPago).toBe(560);
    expect(resumoParcela({amortizacao:1200,juros:1440,valor_pago:2640}).quitada).toBe(true);
  });
  it("exige conferência explícita e não duplica dívida recebida", () => {
    const d = { emprestimo:"11111111-1111-4111-8111-111111111111", montante:7200,taxa:20,quantidade:6,primeiro:"2027-01-01",motivo:"Acordo negociado",chave:"22222222-2222-4222-8222-222222222222",principalEsperado:6000,jurosEsperados:1200,conferido:true };
    expect(criarAcordoSchema.safeParse(d).success).toBe(true);
    expect(criarAcordoSchema.safeParse({...d,conferido:false}).success).toBe(false);
    expect(criarAcordoSchema.safeParse({...d,montante:7201}).success).toBe(false);
  });
  it("recusa prazos, valores e datas inválidos", () => {
    expect(()=>simularAcordo({montante:7200,taxa:20,quantidade:0,primeiro:"2027-01-01"})).toThrow();
    expect(()=>simularAcordo({montante:7200,taxa:20,quantidade:6,primeiro:"2027-02-30"})).toThrow();
  });
});