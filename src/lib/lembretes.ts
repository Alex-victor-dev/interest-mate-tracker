import { brl, dataBR, hojeISO } from "./finance";

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/** Quantos dias faltam para o vencimento, se for lembrete (0 = hoje, 2 = daqui a dois dias). */
export const diasParaLembrete = (vencimento: string, hoje = hojeISO()): 0 | 2 | null => {
  const d = diasEntre(hoje, vencimento);
  return d === 0 || d === 2 ? d : null;
};

/** Telefone brasileiro para o formato do WhatsApp (55 + DDD + número). */
export const telefoneWhatsApp = (telefone: string | null) => {
  const dig = (telefone ?? "").replace(/\D/g, "");
  if (dig.length === 10 || dig.length === 11) return `55${dig}`;
  if ((dig.length === 12 || dig.length === 13) && dig.startsWith("55")) return dig;
  return null;
};

export const mensagemLembrete = (input: {
  nome: string;
  dias: 0 | 2;
  vencimento: string;
  juros: number;
  principal: number;
}) => {
  const primeiro = input.nome.trim().split(/\s+/)[0] ?? "";
  const quando = input.dias === 0 ? "vence hoje" : `vence daqui a dois dias (${dataBR(input.vencimento)})`;
  return `Olá, ${primeiro}! Sua cobrança ${quando}. Pague os juros de ${brl(input.juros)} ou pague o valor integral de ${brl(input.principal + input.juros)} e fique livre.`;
};

export const linkLembrete = (telefone: string, mensagem: string) =>
  `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}`;
