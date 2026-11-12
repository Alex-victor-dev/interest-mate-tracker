/**
 * Planilha CSV no formato que o Excel em português abre direto:
 * ponto e vírgula como separador, aspas nas células e BOM no começo.
 */
const celula = (v: string | number | null | undefined) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const paraCSV = (linhas: (string | number | null | undefined)[][]) =>
  "\uFEFF" + linhas.map((l) => l.map(celula).join(";")).join("\r\n") + "\r\n";

export const baixarCSV = (nome: string, linhas: (string | number | null | undefined)[][]) => {
  const blob = new Blob([paraCSV(linhas)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome.endsWith(".csv") ? nome : `${nome}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
