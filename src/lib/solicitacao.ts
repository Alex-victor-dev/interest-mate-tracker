import { soDig } from "./formalizacao";

export const VALOR_MIN = 50;
export const VALOR_MAX = 100000;
export const LIMITE_POR_DIA = 3;

/** "1.500,50" -> 1500.5 */
export const lerValor = (s: string) => {
  const limpo = (s ?? "").replace(/[^\d,.]/g, "");
  const n = Number(limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

export function validarSolicitacao(i: { nome: string; telefone: string; valor: number }) {
  if (i.nome.trim().length < 3) return "Informe seu nome.";
  const d = soDig(i.telefone);
  if (d.length !== 10 && d.length !== 11) return "Informe um WhatsApp válido com DDD.";
  if (!(i.valor >= VALOR_MIN)) return `O valor mínimo é R$ ${VALOR_MIN}.`;
  if (i.valor > VALOR_MAX) return "Valor acima do permitido.";
  return null;
}
