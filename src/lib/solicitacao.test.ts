import { describe, expect, it } from "vitest";
import { lerValor, validarSolicitacao } from "./solicitacao";

describe("solicitação de empréstimo", () => {
  it("lê valor em reais", () => {
    expect(lerValor("1.500,50")).toBe(1500.5);
    expect(lerValor("2000")).toBe(2000);
  });
  it("aceita pedido válido", () =>
    expect(validarSolicitacao({ nome: "Ana Souza", telefone: "(71) 99999-8888", valor: 1000 })).toBeNull());
  it("exige WhatsApp com DDD", () =>
    expect(validarSolicitacao({ nome: "Ana Souza", telefone: "9999", valor: 1000 })).toMatch(/WhatsApp/));
  it("recusa valor abaixo do mínimo", () =>
    expect(validarSolicitacao({ nome: "Ana Souza", telefone: "71999998888", valor: 10 })).toMatch(/mínimo/));
});
