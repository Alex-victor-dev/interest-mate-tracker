import { describe, expect, it } from "vitest";
import { divergencias, extrairDocumento } from "./documentoIdentidade";
import { rgValido, validarCliente } from "./formalizacao";

const rg = `REPÚBLICA FEDERATIVA DO BRASIL
CARTEIRA DE IDENTIDADE
REGISTRO GERAL 12.345.678-9
NOME
MARIA SOUZA LIMA
DATA DE NASCIMENTO 05/03/1990
CPF 529.982.247-25`;

describe("documento de identidade", () => {
  it("extrai dados de um RG", () => {
    const d = extrairDocumento(rg);
    expect(d.pareceDocumento).toBe(true);
    expect(d.cpf).toBe("529.982.247-25");
    expect(d.cpfValido).toBe(true);
    expect(d.rg).toBe("123456789");
    expect(d.nascimento).toBe("1990-03-05");
    expect(d.nome).toBe("MARIA SOUZA LIMA");
  });
  it("foto que não é documento", () => {
    expect(extrairDocumento("praia sol cachorro feliz").pareceDocumento).toBe(false);
  });
  it("CPF inválido no documento", () => {
    expect(extrairDocumento(rg.replace("247-25", "247-24")).cpfValido).toBe(false);
  });
  it("aponta CPF diferente do digitado", () => {
    const d = extrairDocumento(rg);
    expect(divergencias(d, { nome: "Maria Souza Lima", cpf: "111.444.777-35", rg: "123456789" })).toEqual([
      "o CPF do documento é diferente do digitado",
    ]);
  });
  it("RG inválido", () => {
    expect(rgValido("12.345.678-9")).toBe(true);
    expect(rgValido("123")).toBe(false);
    expect(rgValido("11111111")).toBe(false);
    expect(rgValido("abc")).toBe(false);
    expect(validarCliente({ nome: "A B", cpf: "529.982.247-25", rg: "111" })).toBe("RG inválido (confira os números).");
  });
});
