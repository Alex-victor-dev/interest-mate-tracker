import { describe, expect, it } from "vitest";
import { aposFalha, codigoConfere, estaBloqueado, gerarCodigo, MAX_FALHAS, TAMANHO_CODIGO } from "./areaCliente";

describe("código de acesso do cliente", () => {
  it("tem 8 caracteres sem ambíguos", () => {
    const c = gerarCodigo();
    expect(c).toHaveLength(TAMANHO_CODIGO);
    expect(c).not.toMatch(/[01OIL]/);
  });
  it("não se repete entre gerações", () => {
    expect(new Set(Array.from({ length: 200 }, () => gerarCodigo())).size).toBe(200);
  });
  it("código revogado (null) nunca confere", () => {
    expect(codigoConfere("ABCDEFGH", null)).toBe(false);
  });
  it("código antigo deixa de conferir após troca", () => {
    expect(codigoConfere("abcd-efgh", "ABCDEFGH")).toBe(true);
    expect(codigoConfere("ABCDEFGH", "ZZZZZZZZ")).toBe(false);
  });
  it("bloqueia 15 minutos na 5ª tentativa errada", () => {
    const agora = 1_000_000;
    expect(aposFalha(MAX_FALHAS - 2, agora)).toEqual({ tentativas_falhas: 4, bloqueado_ate: null });
    const b = aposFalha(MAX_FALHAS - 1, agora);
    expect(new Date(b.bloqueado_ate!).getTime()).toBe(agora + 15 * 60000);
    expect(estaBloqueado(b.bloqueado_ate, agora + 14 * 60000)).toBe(true);
    expect(estaBloqueado(b.bloqueado_ate, agora + 16 * 60000)).toBe(false);
  });
});
