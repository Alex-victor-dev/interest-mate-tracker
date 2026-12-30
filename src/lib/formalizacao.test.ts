import { describe, expect, it } from "vitest";
import { cpfValido, cpfVinculadoConfere, statusEfetivo, validarCliente, valorPorExtenso } from "./formalizacao";

describe("formalização", () => {
  it("valida CPF pelos dígitos verificadores", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-24")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
  });
  it("mantém a proposta no cliente selecionado somente com o mesmo CPF", () => {
    expect(cpfVinculadoConfere("529.982.247-25", "52998224725")).toBe(true);
    expect(cpfVinculadoConfere("529.982.247-25", "529.982.247-25")).toBe(true);
    expect(cpfVinculadoConfere("529.982.247-25", "11144477735")).toBe(false);
    expect(cpfVinculadoConfere(null, "52998224725")).toBe(false);
  });
  it("escreve valores por extenso", () => {
    expect(valorPorExtenso(1000)).toBe("mil reais");
    expect(valorPorExtenso(1500.5)).toBe("mil e quinhentos reais e cinquenta centavos");
    expect(valorPorExtenso(2345)).toBe("dois mil trezentos e quarenta e cinco reais");
    expect(valorPorExtenso(1)).toBe("um real");
  });
  it("link expira só nas etapas do cliente", () => {
    const passado = "2020-01-01T00:00:00Z";
    expect(statusEfetivo("AGUARDANDO_PREENCHIMENTO", passado)).toBe("EXPIRADO");
    expect(statusEfetivo("AGUARDANDO_REVISAO_ADMINISTRADOR", passado)).toBe("AGUARDANDO_REVISAO_ADMINISTRADOR");
  });
  it("exige campos obrigatórios do cliente", () => {
    expect(validarCliente({ nome: "Fulano" })).toBe("Informe o nome completo.");
    expect(
      validarCliente({ nome: "Fulano de Tal", cpf: "52998224725", rg: "1234567", nascimento: "1990-01-01", telefone: "71999998888", email: "a@b.com", endereco: "Rua X, 1", cep: "40000-000" }),
    ).toBeNull();
  });
});

import { anexosFaltando as _faltando, tipoDoAnexo as _tipo } from "./formalizacao";

describe("anexos da formalização sem GOV.BR", () => {
  it("lê o tipo pelo nome do arquivo e trata anexos antigos como identificação", () => {
    expect(_tipo("u/formalizacoes/f/anexo-endereco-1.jpg")).toBe("endereco");
    expect(_tipo("u/formalizacoes/f/anexo-cpf-1.pdf")).toBe("cpf");
    expect(_tipo("u/formalizacoes/f/anexo-1700000000000.png")).toBe("rg");
  });
  it("exige documento com foto e comprovante de endereço; CPF e outros são opcionais", () => {
    expect(_faltando([])).toEqual(["rg", "endereco"]);
    expect(_faltando(["rg", "cpf"])).toEqual(["endereco"]);
    expect(_faltando(["endereco", "rg", "outro"])).toEqual([]);
  });
});
