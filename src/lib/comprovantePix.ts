// Leitura gratuita (no navegador) de comprovante Pix: sugere valor, data, pagador e recebedor.
export type DadosComprovante = {
  valor?: number | undefined;
  data?: string | undefined; // AAAA-MM-DD
  pagador?: string | undefined;
  pagadorBanco?: string | undefined;
  recebedor?: string | undefined;
  recebedorBanco?: string | undefined;
  recebedorChave?: string | undefined;
  idTransacao?: string | undefined;
};

const MESES: Record<string, string> = { jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06", jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12" };
const limpar = (s?: string) => s?.replace(/\s+/g, " ").replace(/^[\s:\-–]+|[\s:\-–]+$/g, "").trim() || undefined;

/** Pega o texto logo depois de um rótulo (mesma linha ou linha seguinte). */
function apos(linhas: string[], rotulo: RegExp, campo: RegExp): string | undefined {
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]!;
    if (!rotulo.test(l)) continue;
    const resto = limpar(l.replace(rotulo, ""));
    if (resto && campo.test(resto)) return resto;
    for (const prox of linhas.slice(i + 1, i + 3)) {
      const p = limpar(prox);
      if (p && campo.test(p)) return p;
    }
  }
  return undefined;
}

/** Divide o texto em bloco do pagador (origem) e do recebedor (destino). */
function blocos(linhas: string[]) {
  const iDe = linhas.findIndex((l) => /\b(origem|pagador|quem pagou|dados do pagador|^de\b)/i.test(l.trim()));
  const iPara = linhas.findIndex((l) => /\b(destino|recebedor|favorecido|benefici[áa]rio|quem recebeu|dados do recebedor|^para\b)/i.test(l.trim()));
  const corta = (ini: number, fim: number) => (ini < 0 ? [] : linhas.slice(ini, fim > ini ? fim : ini + 8));
  return { de: corta(iDe, iPara), para: corta(iPara, iDe) };
}

const NOME = /^[A-Za-zÀ-ú][A-Za-zÀ-ú'.\s]{4,60}$/;
const BANCO = /(banco|bank|nu\s?pagamentos|nubank|ita[úu]|bradesco|caixa|santander|inter|c6|picpay|mercado pago|sicoob|sicredi|btg|original|pagbank|neon|next|stone|safra|bb\b)/i;

function dadosConta(bloco: string[]) {
  const nome = apos(bloco, /^(nome|pagador|recebedor|favorecido|benefici[áa]rio|origem|destino|de|para)\s*:?/i, NOME)
    ?? bloco.map((l) => limpar(l)).find((l) => !!l && NOME.test(l) && !BANCO.test(l) && !/(origem|destino|pagador|recebedor|dados|para|de)$/i.test(l));
  const banco = apos(bloco, /^(institui[çc][ãa]o|banco)\s*:?/i, /\w{2,}/) ?? bloco.map((l) => limpar(l)).find((l) => !!l && BANCO.test(l));
  const chave = apos(bloco, /^chave(\s+pix)?\s*:?/i, /\S{4,}/);
  return { nome: nome && !BANCO.test(nome) ? nome : undefined, banco, chave };
}

export function extrairComprovante(bruto: string): DadosComprovante {
  const texto = bruto.replace(/[ \t]+/g, " ");
  const linhas = bruto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const valores = [...texto.matchAll(/R\$\s?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/g)].map((m) => Number(m[1]!.replace(/\./g, "").replace(",", ".")));
  const valor = valores.find((v) => v > 0);

  let data: string | undefined;
  const d1 = texto.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (d1) data = `${d1[3]}-${d1[2]}-${d1[1]}`;
  else {
    const d2 = texto.match(/\b(\d{1,2})\s+(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?\s+(?:de\s+)?(\d{4})\b/i);
    if (d2) data = `${d2[3]}-${MESES[d2[2]!.toLowerCase()]}-${d2[1]!.padStart(2, "0")}`;
  }

  const id = texto.match(/\b(E\d{8}[A-Za-z0-9]{20,30})\b/)?.[1]
    ?? apos(linhas, /^(id\s+da\s+transa[çc][ãa]o|c[óo]digo\s+de\s+autentica[çc][ãa]o|autentica[çc][ãa]o)\s*:?/i, /[A-Za-z0-9]{10,}/)?.replace(/\s/g, "");

  const { de, para } = blocos(linhas);
  const p = dadosConta(de);
  const r = dadosConta(para);
  return {
    valor, data, idTransacao: id,
    pagador: p.nome, pagadorBanco: p.banco,
    recebedor: r.nome, recebedorBanco: r.banco, recebedorChave: r.chave,
  };
}

export const temDados = (d: DadosComprovante) => Object.values(d).some((v) => v !== undefined);

export async function lerComprovante(arquivo: File, aoProgredir?: (m: string) => void): Promise<DadosComprovante> {
  let texto: string;
  if (arquivo.type === "application/pdf") {
    const { lerPdf } = await import("./lerPdf");
    texto = (await lerPdf(arquivo, aoProgredir, { paginas: 2 })).texto;
  } else {
    aoProgredir?.("Lendo o comprovante…");
    const { createWorker } = await import("tesseract.js");
    const w = await createWorker("por");
    try { texto = (await w.recognize(arquivo)).data.text; } finally { await w.terminate(); }
  }
  return extrairComprovante(texto);
}
