import { describe, expect, it } from "vitest";
import { diasParaLembrete, lembreteSocio, mensagemLembrete, telefoneWhatsApp } from "./lembretes";

describe("lembretes", () => {
  it("avisa no dia do vencimento", () => expect(diasParaLembrete("2026-11-12", "2026-11-12")).toBe(0));
  it("avisa dois dias antes", () => expect(diasParaLembrete("2026-11-14", "2026-11-12")).toBe(2));
  it("avisa na véspera, mas não três dias antes", () => {
    expect(diasParaLembrete("2026-11-13", "2026-11-12")).toBe(1);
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

describe("lembrete do sócio ao responsável", () => {
  const input = { cliente: "Cliente exemplo", responsavel: "Credor exemplo", telefoneResponsavel: "(71) 99999-8888", ativo: true, diasAtraso: 3 };
  it("envia para o telefone do responsável", () => {
    const aviso = lembreteSocio(input);
    expect(aviso?.link ? new URL(aviso.link).pathname : null).toBe("/5571999998888");
  });
  it("não oferece lembrete para empréstimo quitado", () => {
    expect(lembreteSocio({ ...input, ativo: false })).toBeNull();
  });
  it("não oferece lembrete para pagamento em dia", () => {
    expect(lembreteSocio({ ...input, diasAtraso: 0 })).toBeNull();
  });
  it("sem contato válido não gera link para um destinatário errado", () => {
    expect(lembreteSocio({ ...input, telefoneResponsavel: null })?.link).toBeNull();
  });
});

describe("lembretes de antecipação", () => {
  it("avisa 7 dias antes conforme configuração", () => {
    expect(diasParaLembrete("2026-12-28", "2026-12-21", 7)).toBe(7);
    expect(diasParaLembrete("2026-12-28", "2026-12-21")).toBeNull();
    expect(diasParaLembrete("2026-12-31", "2026-12-21", 10)).toBe(10);
  });
  it("oferta de R$5 mostra 95, não 100", () => {
    const m = mensagemLembrete({ nome: "Cliente exemplo", dias: 7, vencimento: "2026-12-28", juros: 100, principal: 1000, desconto: 5 });
    expect(m).toContain("5,00 de desconto");
    expect(m).toContain("95,00");
    expect(m).toContain("até hoje");
  });
  it("véspera sem desconto fala amanhã e cobra 100", () => {
    const m = mensagemLembrete({ nome: "Cliente exemplo", dias: 1, vencimento: "2026-12-28", juros: 100, principal: 1000 });
    expect(m).toContain("vence amanhã");
    expect(m).toContain("100,00");
    expect(m).not.toContain("desconto");
  });
});
