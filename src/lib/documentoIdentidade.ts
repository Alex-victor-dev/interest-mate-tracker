// Leitura (OCR gratuito, no navegador) de foto/PDF de RG ou CNH para sugerir dados ao cliente.
import { cpfValido, formatarCpf, soDig } from "./formalizacao";

export type DadosDocumento = {
  pareceDocumento: boolean;
  nome?: string | undefined;
  cpf?: string | undefined;
  cpfValido?: boolean | undefined;
  rg?: string | undefined;
  nascimento?: string | undefined;
};

const PALAVRAS = /(REP[ÚU]BLICA|FEDERATIVA|IDENTIDADE|REGISTRO GERAL|CARTEIRA|HABILITA[ÇC][ÃA]O|DETRAN|FILIA[ÇC][ÃA]O|NATURALIDADE|SECRETARIA|SEGURAN[ÇC]A|EXPEDI[ÇC][ÃA]O|NASCIMENTO|CPF)/gi;

export function extrairDocumento(bruto: string): DadosDocumento {
  const texto = bruto.replace(/[ \t]+/g, " ");
  const chaves = new Set((texto.match(PALAVRAS) ?? []).map((p) => p.toUpperCase()));
  const cpfBruto = texto.match(/\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b/)?.[0];
  const cpf = cpfBruto ? formatarCpf(cpfBruto) : undefined;
  const rg =
    texto.match(/(?:REGISTRO GERAL|RG|IDENTIDADE)[^\dA-Z]{0,15}([\d.\-]{5,14}[0-9Xx]?)/i)?.[1]?.replace(/[^\dXx]/g, "").toUpperCase() ??
    undefined;
  const dn = texto.match(/NASCIMENTO[^\d]{0,20}(\d{2})[/.-](\d{2})[/.-](\d{4})/i);
  const nascimento = dn ? `${dn[3]}-${dn[2]}-${dn[1]}` : undefined;
  const nome = texto
    .match(/NOME(?: E SOBRENOME| CIVIL)?\s*:?\s*\n?\s*([A-ZÀ-Ú]{2,}(?:\s+[A-ZÀ-Ú]{2,}){1,6})/)?.[1]
    ?.split("\n")[0]
    ?.trim();
  return {
    pareceDocumento: chaves.size >= 2 || (!!cpf && chaves.size >= 1),
    nome,
    cpf,
    cpfValido: cpf ? cpfValido(cpf) : undefined,
    rg,
    nascimento,
  };
}

/** Compara o que o documento mostra com o que o cliente digitou. */
export function divergencias(doc: DadosDocumento, c: { nome: string; cpf: string; rg: string }) {
  const lista: string[] = [];
  if (doc.cpf && soDig(c.cpf) && soDig(doc.cpf) !== soDig(c.cpf)) lista.push("o CPF do documento é diferente do digitado");
  if (doc.rg && soDig(c.rg) && soDig(doc.rg) !== soDig(c.rg)) lista.push("o RG do documento é diferente do digitado");
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  if (doc.nome && c.nome.trim() && n(doc.nome) !== n(c.nome)) lista.push("o nome do documento é diferente do digitado");
  return lista;
}

export async function lerDocumento(arquivo: File, aoProgredir?: (m: string) => void): Promise<DadosDocumento> {
  let texto = "";
  if (arquivo.type === "application/pdf") {
    const { lerPdf } = await import("./lerPdf");
    texto = (await lerPdf(arquivo, aoProgredir)).texto;
  } else {
    aoProgredir?.("Lendo a foto do documento…");
    const { createWorker } = await import("tesseract.js");
    const w = await createWorker("por");
    texto = (await w.recognize(arquivo)).data.text;
    await w.terminate();
  }
  return extrairDocumento(texto);
}
