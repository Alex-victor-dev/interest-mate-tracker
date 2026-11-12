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
  it("anexa o Pix copia e cola quando existe", () => {
    const m = mensagemLembrete({
      nome: "Ana",
      dias: 0,
      vencimento: "2026-11-12",
      juros: 300,
      principal: 1000,
      pix: "000201260014br.gov.bcb.pix011152998224725",
    });
    expect(m).toContain("Pix copia e cola:");
    expect(m).toContain("000201260014br.gov.bcb.pix011152998224725");
  });
  it("sem Pix a mensagem não fala em Pix", () => {
    const m = mensagemLembrete({ nome: "Ana", dias: 0, vencimento: "2026-11-12", juros: 300, principal: 1000 });
    expect(m).not.toContain("Pix");
  });
  it("atraso longo sugere quitar de vez", () => {
    const m = mensagemLembrete({ nome: "Ana", dias: -20, vencimento: "2026-10-23", juros: 300, principal: 1000 });
    expect(m).toContain("Já são 20 dias");
    expect(m).toContain("Para encerrar de vez");
    expect(m).toContain("1.300,00");
  });
  it("atraso curto ainda oferece só os juros", () => {
    const m = mensagemLembrete({ nome: "Ana", dias: -3, vencimento: "2026-11-09", juros: 300, principal: 1000 });
    expect(m).toContain("Pague os juros de");
    expect(m).not.toContain("encerrar de vez");
  });
});
