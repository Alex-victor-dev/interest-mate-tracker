import { describe, expect, it } from "vitest";

import { extrairDados } from "./extrairDados";

const doc = `INSTRUMENTO PARTICULAR DE RECONHECIMENTO DE DÍVIDA
Eu, Maria Souza Lima, inscrita no CPF 123.456.789-09, reconheço dever a quantia de R$ 2.500,00,
com juros de 5% ao mês. Data do empréstimo: 10/03/2026. Vencimento: 10/09/2026.`;

describe("extrairDados", () => {
  const d = extrairDados(doc);
  it("nome", () => expect(d.nome).toBe("Maria Souza Lima"));
  it("cpf", () => expect(d.cpf).toBe("123.456.789-09"));
  it("valor", () => expect(d.valor).toBe("2.500,00"));
  it("taxa", () => expect(d.taxa).toBe("5"));
  it("datas", () => {
    expect(d.dataEmprestimo).toBe("10/03/2026");
    expect(d.vencimento).toBe("10/09/2026");
  });
  it("data por extenso", () =>
    expect(extrairDados("pagarei em 5 de dezembro de 2026").vencimento).toBe("05/12/2026"));
});
