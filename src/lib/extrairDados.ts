// Extração por regras (sem IA) dos dados de promissórias / reconhecimento de dívida.
export type DadosExtraidos = {
  nome: string;
  cpf: string;
  valor: string;
  taxa: string;
  dataEmprestimo: string;
  vencimento: string;
};

const MESES: Record<string, string> = {
  janeiro: "01", fevereiro: "02", marco: "03", março: "03", abril: "04", maio: "05", junho: "06",
  julho: "07", agosto: "08", setembro: "09", outubro: "10", novembro: "11", dezembro: "12",
};

const normData = (s: string): string => {
  const m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const ano = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    return `${m[1]!.padStart(2, "0")}/${m[2]!.padStart(2, "0")}/${ano}`;
  }
  const e = s.match(/(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i);
  if (e && MESES[e[2]!.toLowerCase()]) return `${e[1]!.padStart(2, "0")}/${MESES[e[2]!.toLowerCase()]}/${e[3]}`;
  return "";
};

const RE_DATA = /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+de\s+[a-zç]+\s+de\s+\d{4}/i;

function dataPerto(texto: string, chaves: RegExp): string {
  const m = texto.match(new RegExp(`(?:${chaves.source})[^\\d]{0,40}(${RE_DATA.source})`, "i"));
  return m ? normData(m[1]!) : "";
}

export function extrairDados(bruto: string): DadosExtraidos {
  const texto = bruto.replace(/\s+/g, " ");

  const cpf = texto.match(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/)?.[0] ?? "";
  const cpfFmt = cpf.replace(/\D/g, "").replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");

  const valor = texto.match(/R\$\s*([\d.]+,\d{2})/)?.[1] ?? "";

  const taxa =
    texto.match(/(?:juros|taxa)[^%]{0,60}?(\d+(?:[.,]\d+)?)\s*%/i)?.[1] ??
    texto.match(/(\d+(?:[.,]\d+)?)\s*%\s*(?:ao|a\.)\s*m/i)?.[1] ??
    "";

  // Nome: "Eu, FULANO, ..." ou "Devedor(a): FULANO" ou nome antes do CPF.
  const nome =
    texto.match(/(?:devedor(?:a)?|emitente|nome)\s*:?\s*([A-ZÀ-Ú][A-Za-zÀ-ú]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][A-Za-zÀ-ú]+)+)/)?.[1] ??
    texto.match(/\bEu,?\s+([A-ZÀ-Ú][A-Za-zÀ-ú]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][A-Za-zÀ-ú]+)+)/)?.[1] ??
    texto.match(/([A-ZÀ-Ú][A-Za-zÀ-ú]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][A-Za-zÀ-ú]+)+)[,\s]+(?:inscrit[oa] no |portador[a]? do )?CPF/i)?.[1] ??
    "";

  const vencimento = dataPerto(texto, /vencimento|vence(?:r)? em|pagar(?:ei)? em|até o dia|até/);
  let dataEmprestimo = dataPerto(texto, /data do empr[ée]stimo|emitid[oa] em|recebi em|data/);
  if (!dataEmprestimo || dataEmprestimo === vencimento) {
    const todas = [...texto.matchAll(new RegExp(RE_DATA.source, "gi"))].map((m) => normData(m[0]));
    dataEmprestimo = todas.find((d) => d && d !== vencimento) ?? "";
  }

  return { nome: nome.trim(), cpf: cpf ? cpfFmt : "", valor, taxa: taxa.replace(".", ","), dataEmprestimo, vencimento };
}
