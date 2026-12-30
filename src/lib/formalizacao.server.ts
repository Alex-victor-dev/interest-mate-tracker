import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { textoBaseJuros, type BaseJuros } from "./baseJuros";
import { formatarCpf, valorPorExtenso, type DadosCliente, type DadosCredor } from "./formalizacao";

export async function sha256(texto: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function novoToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Indício técnico de assinatura digital no PDF (não confirma validade jurídica). */
export function pareceAssinado(bytes: Uint8Array) {
  const t = new TextDecoder("latin1").decode(bytes);
  return t.includes("/ByteRange") && (t.includes("/Sig") || t.includes("adbe.pkcs7") || t.includes("ETSI.CAdES"));
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const dataExtenso = (iso: string) => {
  const meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} de ${meses[(m ?? 1) - 1]} de ${a}`;
};

export type DadosPdf = {
  id: string;
  valor: number;
  taxa: number;
  periodicidade: string;
  dataInicio: string;
  dataVencimento: string;
  diaVencimento: number;
  condicoes: string | null;
  /** null = proposta antiga, sem cláusula de base. */
  baseJuros?: BaseJuros | null;
  local: string;
  emissao: string;
  credor: DadosCredor;
  cliente: DadosCliente;
};

/** Deixa o texto compatível com a fonte padrão do PDF (remove emojis e símbolos que ela não desenha). */
export function textoPdf(t: string) {
  return String(t ?? "")
    .replace(/[\u00a0\u202f\u2007\t\r\n]/g, " ")
    .replace(/[\u2018\u2019\u201a]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7e\u00a1-\u00ff·•€]/g, "");
}

export async function gerarPdfPromissoria(d: DadosPdf) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Nota Promissória ${d.id.slice(0, 8).toUpperCase()}`);
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]);
  const M = 56, L = 595 - 2 * M;
  let y = 842 - M;
  const cinza = rgb(0.35, 0.35, 0.35);

  const novaPagina = () => {
    page = pdf.addPage([595, 842]);
    y = 842 - M;
  };
  const texto = (t: string, o: { tam?: number; bold?: boolean; cor?: ReturnType<typeof rgb>; centro?: boolean; esp?: number } = {}) => {
    const tam = o.tam ?? 10, f = o.bold ? negrito : fonte;
    const palavras = textoPdf(t).split(/\s+/);
    let linha = "";
    const linhas: string[] = [];
    for (const p of palavras) {
      const teste = linha ? `${linha} ${p}` : p;
      if (f.widthOfTextAtSize(teste, tam) > L) {
        linhas.push(linha);
        linha = p;
      } else linha = teste;
    }
    if (linha) linhas.push(linha);
    for (const l of linhas) {
      if (y < M + 20) novaPagina();
      const x = o.centro ? M + (L - f.widthOfTextAtSize(l, tam)) / 2 : M;
      page.drawText(l, { x, y, size: tam, font: f, color: o.cor ?? rgb(0.1, 0.1, 0.1) });
      y -= tam * 1.45;
    }
    y -= o.esp ?? 6;
  };
  const linhaH = () => {
    page.drawLine({ start: { x: M, y }, end: { x: M + L, y }, thickness: 0.6, color: rgb(0.75, 0.75, 0.75) });
    y -= 14;
  };

  const { credor: cr, cliente: cl } = d;
  const ident = d.id.slice(0, 8).toUpperCase();
  texto("NOTA PROMISSÓRIA", { tam: 18, bold: true, centro: true, esp: 2 });
  texto(`Nº ${ident}  ·  Valor: ${brl(d.valor)}  ·  Vencimento: ${dataBR(d.dataVencimento)}`, { tam: 10, centro: true, cor: cinza, esp: 12 });
  linhaH();

  texto(
    `No dia ${dataExtenso(d.dataVencimento)}, pagarei por esta única via de NOTA PROMISSÓRIA a ${cr.nome}, inscrito(a) no CPF sob o nº ${formatarCpf(cr.cpf)}, ou à sua ordem, a quantia de ${brl(d.valor)} (${valorPorExtenso(d.valor)}), em moeda corrente nacional.`,
    { tam: 11, esp: 10 },
  );

  texto("EMITENTE (DEVEDOR)", { bold: true, tam: 10, esp: 2 });
  texto(`${cl.nome} · CPF ${formatarCpf(cl.cpf)} · RG ${cl.rg} · Nascimento ${dataBR(cl.nascimento)}`, { esp: 0 });
  texto(`Endereço: ${cl.endereco}, CEP ${cl.cep} · Telefone ${cl.telefone} · E-mail ${cl.email}`, { esp: 10 });

  texto("BENEFICIÁRIO (CREDOR)", { bold: true, tam: 10, esp: 2 });
  texto(
    [
      `${cr.nome} · CPF ${formatarCpf(cr.cpf)}`,
      cr.rg ? `RG ${cr.rg}` : "",
      cr.endereco ? `Endereço: ${cr.endereco}` : "",
      cr.telefone ? `Telefone ${cr.telefone}` : "",
    ].filter(Boolean).join(" · "),
    { esp: 10 },
  );

  texto("CONDIÇÕES", { bold: true, tam: 10, esp: 2 });
  texto(`Valor principal recebido pelo emitente em ${dataBR(d.dataInicio)}: ${brl(d.valor)} (${valorPorExtenso(d.valor)}).`, { esp: 0 });
  texto(
    `Juros remuneratórios de ${d.taxa.toLocaleString("pt-BR")}% ao mês (periodicidade ${d.periodicidade}), equivalentes a ${brl((d.valor * d.taxa) / 100)} por mês, pagáveis todo dia ${d.diaVencimento} até o pagamento integral do principal.`,
    { esp: 0 },
  );
  texto(`Vencimento do principal: ${dataBR(d.dataVencimento)}. O pagamento antecipado do principal não reduz os juros do mês em curso.`, { esp: 0 });
  if (d.baseJuros) texto(textoBaseJuros(d.baseJuros, d.valor, d.taxa), { esp: 0 });
  if (d.condicoes) texto(`Condições adicionais: ${d.condicoes}`, { esp: 0 });
  texto(
    "Em caso de atraso, incidirão apenas os encargos permitidos pela legislação vigente, limitados aos patamares legais, inclusive quanto à taxa de juros pactuada. Cláusulas ou taxas acima do permitido em lei não serão exigíveis.",
    { esp: 10 },
  );

  texto("DECLARAÇÃO", { bold: true, tam: 10, esp: 2 });
  texto(
    "O emitente declara ter conferido seus dados pessoais e as condições acima, reconhecendo a obrigação de pagar a quantia indicada. O emitente aceita este título eletronicamente, por link individual enviado pelo credor, com registro de data, hora e endereço de acesso, e apresenta seus documentos de identificação e comprovante de endereço.",
    { esp: 14 },
  );

  texto(`${d.local}, ${dataExtenso(d.emissao)}.`, { esp: 40 });

  if (y < M + 120) novaPagina();
  const col = L / 2 - 10;
  page.drawLine({ start: { x: M, y }, end: { x: M + col, y }, thickness: 0.8 });
  page.drawLine({ start: { x: M + L - col, y }, end: { x: M + L, y }, thickness: 0.8 });
  y -= 14;
  page.drawText("Emitente (devedor)", { x: M, y, size: 9, font: negrito });
  page.drawText("Beneficiário (credor)", { x: M + L - col, y, size: 9, font: negrito });
  y -= 12;
  page.drawText(textoPdf(cl.nome).slice(0, 40), { x: M, y, size: 9, font: fonte });
  page.drawText(textoPdf(cr.nome).slice(0, 40), { x: M + L - col, y, size: 9, font: fonte });
  y -= 12;
  page.drawText("Aceite eletrônico registrado", { x: M, y, size: 8, font: fonte, color: cinza });
  page.drawText("Aprovação do credor registrada", { x: M + L - col, y, size: 8, font: fonte, color: cinza });

  const paginas = pdf.getPages();
  paginas.forEach((p, i) =>
    p.drawText(`Documento ${d.id} · página ${i + 1}/${paginas.length}`, { x: M, y: 28, size: 7, font: fonte, color: cinza }),
  );
  return pdf.save();
}

/** Ponto do endereço no mapa (OpenStreetMap). Envia só endereço e CEP; null se não achar ou falhar. */
export async function localizarEndereco(endereco: string, cep: string): Promise<{ lat: number; lng: number } | null> {
  const q = `${endereco} ${cep}`.trim();
  if (q.length < 8) return null;
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": "JurosEmDia/1.0 (formalizacao)", "Accept-Language": "pt-BR" }, signal: AbortSignal.timeout(6000) },
    );
    if (!r.ok) return null;
    const [p] = (await r.json()) as { lat?: string; lon?: string }[];
    const lat = Number(p?.lat), lng = Number(p?.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) && p?.lat ? { lat, lng } : null;
  } catch {
    return null;
  }
}
