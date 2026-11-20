import { describe, expect, it } from "vitest";
import { extrairComprovante } from "./comprovantePix";

const NUBANK = `Comprovante de transferência
20 NOV 2026 - 10:32:11
Valor
R$ 1.250,00
Tipo de transferência
Pix
Destino
Nome
Alex Pereira Santos
CPF
•••.456.789-••
Instituição
NU PAGAMENTOS - IP
Chave Pix
alex@exemplo.com
Origem
Nome
Joao Exemplo Silva
Instituição
BANCO INTER
ID da transação:
E18236120202611201332s0123456ABC`;

describe("leitura de comprovante Pix", () => {
  const d = extrairComprovante(NUBANK);
  it("lê o valor", () => expect(d.valor).toBe(1250));
  it("lê a data com mês por extenso", () => expect(d.data).toBe("2026-11-20"));
  it("lê quem recebeu", () => {
    expect(d.recebedor).toBe("Alex Pereira Santos");
    expect(d.recebedorBanco).toBe("NU PAGAMENTOS - IP");
    expect(d.recebedorChave).toBe("alex@exemplo.com");
  });
  it("lê quem pagou", () => {
    expect(d.pagador).toBe("Joao Exemplo Silva");
    expect(d.pagadorBanco).toBe("BANCO INTER");
  });
  it("lê o ID do Pix", () => expect(d.idTransacao).toBe("E18236120202611201332s0123456ABC"));
  it("lê data dd/mm/aaaa", () => expect(extrairComprovante("Pago em 05/11/2026 R$ 80,00").data).toBe("2026-11-05"));
});
