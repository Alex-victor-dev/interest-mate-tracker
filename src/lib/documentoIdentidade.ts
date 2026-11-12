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

const PALAVRAS = /(REP[ÚU]BLICA|FEDERATIVA|IDENTIDADE|REGISTRO GERAL|CARTEIRA|HABILITA[ÇC][ÃA]O|DETRAN|FILIA[ÇC][ÃA]O|NATURALIDADE|SECRETARIA|SEGURAN[ÇC]A|EXPEDI[ÇC][ÃA]O|NASCIMENTO|CPF|CNH|VALIDADE|BRASIL|NACIONAL|TR[ÂA]NSITO|ASSINATURA|EMISS[ÃA]O|DOC\.? IDENTIDADE|PERMISS[ÃA]O)/gi;

export function extrairDocumento(bruto: string): DadosDocumento {
  const texto = bruto.replace(/[ \t]+/g, " ");
  const chaves = new Set((texto.match(PALAVRAS) ?? []).map((p) => p.toUpperCase()));
  const cpfBruto = texto.match(/\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b/)?.[0];
  const cpf = cpfBruto ? formatarCpf(cpfBruto) : undefined;
  const rg =
    texto.match(/(?:REGISTRO GERAL|RG|IDENTIDADE)[^\dA-Z]{0,15}([\d.\-]{5,14}[0-9Xx]?)/i)?.[1]?.replace(/[^\dXx]/g, "").toUpperCase() ??
    undefined;
  const linhas = bruto.split("\n");
  const depois = (rotulo: RegExp) => {
    const i = linhas.findIndex((l) => rotulo.test(l));
    return i < 0 ? [] : linhas.slice(i + 1, i + 3);
  };
  const dn =
    texto.match(/NASCIMENTO[^\d]{0,20}(\d{2})[/.-](\d{2})[/.-](\d{4})/i) ??
    depois(/NASCIMENTO/i).join(" ").match(/(\d{2})[/.-](\d{2})[/.-](\d{4})/);
  const nascimento = dn ? `${dn[3]}-${dn[2]}-${dn[1]}` : undefined;
  const nomeCnh = depois(/NOME E SOBRENOME/i)
    .map((l) => l.match(/[A-ZÀ-Ú]{2,}(?:\s+[A-ZÀ-Ú]{2,}){1,6}/)?.[0])
    .find(Boolean);
  const rgCnh = depois(/DOC\.? IDENTIDADE/i).join(" ").match(/\b(\d{5,14}[0-9Xx]?)\b/)?.[1];
  const nome = nomeCnh ?? texto
    .match(/NOME(?: E SOBRENOME| CIVIL)?\s*:?\s*\n?\s*([A-ZÀ-Ú]{2,}(?:\s+[A-ZÀ-Ú]{2,}){1,6})/)?.[1]
    ?.split("\n")[0]
    ?.trim();
  return {
    pareceDocumento: chaves.size >= 2 || (!!cpf && chaves.size >= 1),
    nome,
    cpf,
    cpfValido: cpf ? cpfValido(cpf) : undefined,
    rg: rgCnh ?? rg,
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
  const inicio = new Uint8Array(await arquivo.slice(0, 5).arrayBuffer());
  const ehPdf =
    arquivo.type === "application/pdf" ||
    /\.pdf$/i.test(arquivo.name) ||
    String.fromCharCode(...inicio) === "%PDF-";
  if (ehPdf) {
    const { lerPdf } = await import("./lerPdf");
    texto = (await lerPdf(arquivo, aoProgredir)).texto;
    const doTexto = extrairDocumento(texto);
    if (doTexto.cpf) return doTexto;
    // CNH/RG digital: os dados ficam em imagem dentro do PDF — lê em alta resolução.
    aoProgredir?.("Lendo os dados do documento (pode levar 1 minuto)…");
    texto = (await lerPdf(arquivo, aoProgredir, { forcarOcr: true, escala: 4.2, paginas: 1 })).texto;
  } else {
    aoProgredir?.("Lendo a foto do documento…");
    const { createWorker } = await import("tesseract.js");
    const w = await createWorker("por");
    let melhor: DadosDocumento | null = null;
    let pontos = -1;
    try {
      for (const giro of [0, 90, 270, 180]) {
        const img = await prepararImagem(arquivo, giro);
        const t = (await w.recognize(img)).data.text;
        const d = extrairDocumento(t);
        const p = (t.match(PALAVRAS)?.length ?? 0) + (d.cpf ? 3 : 0) + (d.nome ? 1 : 0);
        if (p > pontos) { pontos = p; melhor = d; }
        if (d.pareceDocumento && d.cpf) break;
      }
    } finally {
      await w.terminate();
    }
    return melhor ?? { pareceDocumento: false };
  }
  return extrairDocumento(texto);
}

/** Reduz, gira e deixa em tons de cinza com mais contraste (fotos de celular são grandes e escuras). */
async function prepararImagem(arquivo: File, giro: number): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const esc = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * esc), h = Math.round(bmp.height * esc);
  const lado = giro % 180 !== 0;
  const c = document.createElement("canvas");
  c.width = lado ? h : w;
  c.height = lado ? w : h;
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((giro * Math.PI) / 180);
  ctx.filter = "grayscale(1) contrast(1.6) brightness(1.1)";
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  return c;
}
