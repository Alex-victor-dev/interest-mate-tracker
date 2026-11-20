import { describe, expect, it } from "vitest";
import { statusIndicacao } from "./indicacoes";
describe("bônus de indicação", () => {
  it("aguarda enquanto a 1ª cobrança não foi paga", () => {
    expect(statusIndicacao([{ mes_referencia: "2026-02-01", status: "pago" }, { mes_referencia: "2026-01-01", status: "pendente" }], null)).toBe("aguardando");
    expect(statusIndicacao([], null)).toBe("aguardando");
  });
  it("libera quando a 1ª cobrança foi paga", () => {
    expect(statusIndicacao([{ mes_referencia: "2026-01-01", status: "pago" }], null)).toBe("liberado");
  });
  it("fica pago quando o credor marca", () => {
    expect(statusIndicacao([], "2026-03-01T00:00:00Z")).toBe("pago");
  });
});
