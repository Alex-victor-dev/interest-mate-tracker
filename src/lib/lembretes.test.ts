import { describe, expect, it } from "vitest";
import { diasParaLembrete, mensagemLembrete, telefoneWhatsApp } from "./lembretes";

describe("lembretes", () => {
  it("avisa no dia do vencimento", () => expect(diasParaLembrete("2026-11-12", "2026-11-12")).toBe(0));
  it("avisa dois dias antes", () => expect(diasParaLembrete("2026-11-14", "2026-11-12")).toBe(2));
  it("não avisa um ou três dias antes", () => {
    expect(diasParaLembrete("2026-11-13", "2026-11-12")).toBeNull();
    expect(diasParaLembrete("2026-11-15", "2026-11-12")).toBeNull();
  });
  it("avisa atrasados todo dia até pagar", () => {
    expect(diasParaLembrete("2026-11-11", "2026-11-12")).toBe(-1);
    expect(diasParaLembrete("2026-11-02", "2026-11-12")).toBe(-10);
  });
  it("mensagem de atraso diz quantos dias", () => {
    const m = mensagemLembrete({ nome: "Ana", dias: -3, vencimento: "2026-11-09", juros: 300, principal: 1000 });
    expect(m).toContain("atrasada há 3 dias");
  });
  it("formata celular com DDD", () => expect(telefoneWhatsApp("(71) 99999-8888")).toBe("5571999998888"));
  it("mensagem inclui juros e valor integral", () => {
    const m = mensagemLembrete({ nome: "Gilberto Silva", dias: 0, vencimento: "2026-12-09", juros: 300, principal: 1000 });
    expect(m).toContain("vence hoje");
    expect(m).toMatch(/300,00/);
    expect(m).toMatch(/1\.300,00/);
  });
});
