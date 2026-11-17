import { describe, expect, it } from "vitest";
import { erroComprovante } from "./areaCliente";

const base = { jurosRestantes: 100, previsto: 100, valorJuros: 100, valorAmortizacao: 0, amortizacaoHabilitada: false };

describe("comprovante do cliente", () => {
  it("aceita juros inteiros", () => expect(erroComprovante(base)).toBeNull());
  it("aceita juros parciais", () => expect(erroComprovante({ ...base, valorJuros: 40 })).toBeNull());
  it("recusa juros acima do que falta", () => expect(erroComprovante({ ...base, valorJuros: 150 })).not.toBeNull());
  it("recusa amortização desligada", () => expect(erroComprovante({ ...base, valorAmortizacao: 300 })).toMatch(/liberada/));
  it("amortização exige juros por inteiro", () =>
    expect(erroComprovante({ ...base, amortizacaoHabilitada: true, valorJuros: 50, valorAmortizacao: 300 })).toMatch(/inteiro/));
  it("amortização mínima 2× juros", () => {
    expect(erroComprovante({ ...base, amortizacaoHabilitada: true, valorAmortizacao: 199 })).toMatch(/mínima/);
    expect(erroComprovante({ ...base, amortizacaoHabilitada: true, valorAmortizacao: 200 })).toBeNull();
  });
});
