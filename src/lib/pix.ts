import { cpfValido, soDig } from "./formalizacao";

/**
 * Gerador de "Pix copia e cola" (BR Code / EMV) sem nenhuma API externa.
 * O código é montado no app e conferido pelo próprio banco do credor ao receber.
 */

const semAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Deixa só o que o padrão aceita (letras, números, espaço, ponto e hífen) e limita o tamanho. */
const limpar = (s: string, max: number) =>
  semAcentos(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9 .-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, "0")}${valor}`;

/** CRC-16/CCITT-FALSE, o mesmo que o Pix exige no final do código. */
export const crc16 = (s: string) => {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
};

export function cnpjValido(cnpj: string) {
  const d = soDig(cnpj);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (base: string, pesos: number[]) => {
    const soma = pesos.reduce((s, p, i) => s + Number(base[i]) * p, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return (
    dv(d.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) &&
    dv(d.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13])
  );
}

/** CPF, CNPJ, e-mail, telefone brasileiro ou chave aleatória de 32 caracteres. */
export function chavePixValida(chave: string) {
  const c = (chave ?? "").trim();
  if (!c) return false;
  const d = soDig(c);
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(c)) return true;

  if (d.length === 11) return cpfValido(c);
  if (d.length === 14) return cnpjValido(c);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c)) return true;
  if (d.length >= 12 && d.length <= 15 && d.startsWith("55")) return true;
  return false;
}

export const rotuloChavePix = (chave: string) => {
  const c = (chave ?? "").trim();
  const d = soDig(c);
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(c)) return "chave aleatória";
  if (d.length === 11) return "CPF";
  if (d.length === 14) return "CNPJ";
  if (c.includes("@")) return "e-mail";
  if (d.length >= 12 && d.startsWith("55")) return "telefone";
  return "chave";
};

/** Deixa a chave no formato exato que o Banco Central espera. */
export function normalizarChavePix(chave: string) {
  const c = (chave ?? "").trim();
  const d = soDig(c);
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(c)) {
    const h = c.replace(/-/g, "").toLowerCase();
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }
  if (c.includes("@")) return c.toLowerCase();
  if (d.length === 11 && cpfValido(c)) return d;
  if (d.length === 14) return d;
  if (d.length >= 12 && d.startsWith("55")) return `+${d}`;
  return c;
}

/**
 * Monta o Pix copia e cola. `valor` entra no código (cobrança dinâmica),
 * então o cliente paga exatamente o valor dos juros daquele mês.
 */
export function gerarPix(input: {
  chave: string;
  nome: string;
  cidade: string;
  valor: number;
  txid?: string;
}) {
  const chave = (input.chave ?? "").trim();
  if (!chavePixValida(chave)) throw new Error("Chave Pix inválida.");
  const valor = Math.round(Number(input.valor) * 100) / 100;
  if (!(valor > 0)) throw new Error("Valor precisa ser maior que zero.");

  const conta =
    campo("00", "br.gov.bcb.pix") +
    campo("01", normalizarChavePix(chave));

  const txid = (input.txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";

  const corpo =
    campo("00", "01") +
    campo("01", "11") +
    campo("26", conta) +
    campo("52", "0000") +
    campo("53", "986") +
    campo("54", valor.toFixed(2)) +
    campo("58", "BR") +
    campo("59", limpar(input.nome, 25) || "CREDOR") +
    campo("60", limpar(input.cidade, 15) || "BRASIL") +
    campo("62", campo("05", txid)) +
    "6304";

  return corpo + crc16(corpo);
}
