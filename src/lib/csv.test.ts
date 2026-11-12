import { describe, expect, it } from "vitest";

import { paraCSV } from "./csv";

describe("paraCSV", () => {
  it("usa ponto e vírgula e começa com BOM para o Excel abrir certo", () => {
    const saida = paraCSV([
      ["Nome", "Telefone"],
      ["Alex", "5571999998888"],
    ]);
    expect(saida.startsWith("\uFEFF")).toBe(true);
    expect(saida).toContain("Nome;Telefone");
    expect(saida.endsWith("\r\n")).toBe(true);
  });

  it("protege célula que tem ponto e vírgula, aspas ou quebra de linha", () => {
    const saida = paraCSV([["Observações"], ["pagou; depois"], ['"à vista"'], ["duas\nlinhas"]]);
    expect(saida).toContain('"pagou; depois"');
    expect(saida).toContain('"""à vista"""');
    expect(saida).toContain('"duas\nlinhas"');
  });

  it("deixa célula vazia quando não tem valor", () => {
    expect(paraCSV([["a", null, undefined, ""]])).toBe("\uFEFFa;;;\r\n");
  });
});
