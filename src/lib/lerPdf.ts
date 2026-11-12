// Leitura de PDF no navegador: texto via pdf.js; OCR gratuito (tesseract.js) só se não houver texto.
export async function lerPdf(
  arquivo: File,
  aoProgredir?: (msg: string) => void,
  opc: { forcarOcr?: boolean; escala?: number; paginas?: number } = {},
): Promise<{ texto: string; ocr: boolean }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;

  const doc = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
  let texto = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const pag = await doc.getPage(i);
    const conteudo = await pag.getTextContent();
    texto += conteudo.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
  }
  if (!opc.forcarOcr && texto.replace(/\s/g, "").length > 40) return { texto, ocr: false };

  aoProgredir?.("Documento escaneado — lendo imagem (OCR)…");
  const { createWorker } = await import("tesseract.js");
  const ocr = await createWorker("por");
  texto = "";
  for (let i = 1; i <= Math.min(doc.numPages, opc.paginas ?? 5); i++) {
    const pag = await doc.getPage(i);
    const vp = pag.getViewport({ scale: opc.escala ?? 2 });
    const canvas = document.createElement("canvas");
    canvas.width = vp.width;
    canvas.height = vp.height;
    await pag.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
    texto += (await ocr.recognize(canvas)).data.text + "\n";
  }
  await ocr.terminate();
  return { texto, ocr: true };
}
