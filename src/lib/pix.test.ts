import { describe, expect, it } from "vitest";

import { chavePixValida, crc16, gerarPix } from "./pix";

/** Lê o código EMV de volta, campo por campo — se os tamanhos estiverem errados, quebra. */
const ler = (codigo: string) => {
  const out: Record<string, string> = {};
  let i = 0;
  while (i + 4 <= codigo.length) {
    const id = codigo.slice(i, i + 2);
    const n = Number(codigo.slice(i + 2, i + 4));
    out[id] = codigo.slice(i + 4, i + 4 + n);
    i += 4 + n;
  }
  return out;
};

describe("crc16 do Pix", () => {
  it("bate com o valor de referência do CRC-16/CCITT-FALSE", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
});

describe("gerarPix", () => {
  const codigo = gerarPix({
    chave: "529.982.247-25",
    nome: "Alex Silva",
    cidade: "Salvador, BA",
    valor: 300,
    txid: "a1b2c3",
  });

  it("monta um código que o leitor consegue separar campo por campo", () => {
    const f = ler(codigo);
    expect(f["00"]).toBe("01");
    expect(f["01"]).toBe("11");
    expect(f["52"]).toBe("0000");
    expect(f["53"]).toBe("986");
    expect(f["54"]).toBe("300.00");
    expect(f["58"]).toBe("BR");
    expect(f["59"]).toBe("ALEX SILVA");
    expect(f["60"]).toBe("SALVADOR BA");
  });

  it("guarda a chave Pix dentro do campo da conta", () => {
    expect(ler(codigo)["26"]).toContain("br.gov.bcb.pix");
    expect(ler(codigo)["26"]).toContain("011152998224725");
  });

  it("termina com o CRC calculado sobre todo o resto", () => {
    expect(codigo.slice(-4)).toBe(crc16(codigo.slice(0, -4)));
    expect(codigo.slice(-8, -4)).toBe("6304");
  });

  it("tira acentos do nome e da cidade", () => {
    const c = gerarPix({ chave: "joao@email.com", nome: "SÃO JOÃO", cidade: "São Paulo", valor: 12.5 });
    const f = ler(c);
    expect(f["59"]).toBe("SAO JOAO");
    expect(f["60"]).toBe("SAO PAULO");
    expect(f["54"]).toBe("12.50");
    expect(c).not.toContain("Ã");
  });

  it("recusa chave inválida e valor zero", () => {
    expect(() => gerarPix({ chave: "abc", nome: "X", cidade: "Y", valor: 10 })).toThrow();
    expect(() => gerarPix({ chave: "529.982.247-25", nome: "X", cidade: "Y", valor: 0 })).toThrow();
  });
});

describe("chavePixValida", () => {
  it("aceita os cinco tipos de chave", () => {
    expect(chavePixValida("529.982.247-25")).toBe(true);
    expect(chavePixValida("11.222.333/0001-81")).toBe(true);
    expect(chavePixValida("joao@email.com")).toBe(true);
    expect(chavePixValida("5571999998888")).toBe(true);
    expect(chavePixValida("c1a2b3d4e5f60718293a4b5c6d7e8f90")).toBe(true);
  });

  it("recusa CPF repetido, texto solto e e-mail sem @", () => {
    expect(chavePixValida("111.111.111-11")).toBe(false);
    expect(chavePixValida("minha chave")).toBe(false);
    expect(chavePixValida("joao@email")).toBe(false);
    expect(chavePixValida("")).toBe(false);
  });
});

describe("formato da chave no Pix", () => {
  it("preserva e-mail com @ e chave aleatória com hífens, telefone com +55", async () => {
    const { normalizarChavePix } = await import("./pix");
    expect(normalizarChavePix("Joao@Email.com")).toBe("joao@email.com");
    expect(normalizarChavePix("123E4567E89B12D3A456426614174000")).toBe("123e4567-e89b-12d3-a456-426614174000");
    expect(normalizarChavePix("55 71 99999-8888")).toBe("+5571999998888");
  });
});
