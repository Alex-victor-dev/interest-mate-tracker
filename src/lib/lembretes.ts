import { brl, dataBR, hojeISO } from "./finance";

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/** Dias até o vencimento quando há lembrete: 2 (daqui a dois dias), 0 (hoje) ou negativo (atrasado, todo dia até pagar). */
export const diasParaLembrete = (vencimento: string, hoje = hojeISO()): number | null => {
  const d = diasEntre(hoje, vencimento);
  return d === 0 || d === 2 || d < 0 ? d : null;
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
  dias: number;
  vencimento: string;
  juros: number;
  principal: number;
}) => {
  const primeiro = input.nome.trim().split(/\s+/)[0] ?? "";
  if (input.dias < 0) {
    const n = -input.dias;
    return `Olá, ${primeiro}! Sua cobrança venceu em ${dataBR(input.vencimento)} e está atrasada há ${n} dia${n > 1 ? "s" : ""}. Pague os juros de ${brl(input.juros)} ou pague o valor integral de ${brl(input.principal + input.juros)} e fique livre.`;
  }
  const quando = input.dias === 0 ? "vence hoje" : `vence daqui a dois dias (${dataBR(input.vencimento)})`;
  return `Olá, ${primeiro}! Sua cobrança ${quando}. Pague os juros de ${brl(input.juros)} ou pague o valor integral de ${brl(input.principal + input.juros)} e fique livre.`;
};

export const linkLembrete = (telefone: string, mensagem: string) =>
  `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}`;
