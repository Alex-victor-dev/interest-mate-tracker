import { brl, dataBR, hojeISO } from "./finance";

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000);

/** Dias até o vencimento quando há lembrete: 2 (daqui a dois dias), 0 (hoje) ou negativo (atrasado, todo dia até pagar). */
export const diasParaLembrete = (vencimento: string, hoje = hojeISO(), antecedencia?: number): number | null => {
  const d = diasEntre(hoje, vencimento);
  return d === 0 || d === 1 || d === 2 || d === antecedencia || d < 0 ? d : null;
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
  pix?: string | null;
  desconto?: number;
}) => {
  const primeiro = input.nome.trim().split(/\s+/)[0] ?? "";
  const total = input.principal + input.juros;
  let msg: string;
  if ((input.desconto ?? 0) > 0) {
    msg = `Olá, ${primeiro}! Sua cobrança de juros de ${brl(input.juros)} vence em ${dataBR(input.vencimento)}. Antecipando o pagamento até hoje, com ${input.dias} dias de antecedência, você ganha ${brl(input.desconto ?? 0)} de desconto e paga ${brl(input.juros - (input.desconto ?? 0))}. Envie o comprovante para conferência.`;
  } else if (input.dias < 0) {
    const n = -input.dias;
    const fim =
      n >= 15
        ? ` Já são ${n} dias. Para encerrar de vez, pague o valor integral de ${brl(total)} e fique livre.`
        : ` Pague os juros de ${brl(input.juros)} ou pague o valor integral de ${brl(total)} e fique livre.`;
    msg = `Olá, ${primeiro}! Sua cobrança venceu em ${dataBR(input.vencimento)} e está atrasada há ${n} dia${n > 1 ? "s" : ""}.${fim}`;
  } else {
    const quando = input.dias === 0 ? "vence hoje" : input.dias === 1 ? `vence amanhã (${dataBR(input.vencimento)})` : `vence daqui a ${input.dias} dias (${dataBR(input.vencimento)})`;
    msg = `Olá, ${primeiro}! Sua cobrança ${quando}. Pague os juros de ${brl(input.juros)} ou pague o valor integral de ${brl(total)} e fique livre.`;
  }
  if (input.pix) msg += `\n\nPix copia e cola:\n${input.pix}`;
  return msg;
};

export const linkLembrete = (telefone: string, mensagem: string) =>
  `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}`;

/** Lembrete do investidor ao credor responsável, nunca ao cliente final. */
export const lembreteSocio = (input: {
  cliente: string;
  responsavel: string;
  telefoneResponsavel: string | null;
  ativo: boolean;
  diasAtraso: number;
}) => {
  if (!input.ativo || input.diasAtraso <= 0) return null;
  const mensagem = `Olá, ${input.responsavel || "responsável"}! No meu painel de sócio, o pagamento de ${input.cliente} está atrasado há ${input.diasAtraso} dia${input.diasAtraso === 1 ? "" : "s"}. Você tem uma previsão de quando esse cliente vai pagar? Se já pagou, pode atualizar o registro no sistema? Obrigado!`;
  const telefone = telefoneWhatsApp(input.telefoneResponsavel);
  return { mensagem, link: telefone ? linkLembrete(telefone, mensagem) : null };
};
