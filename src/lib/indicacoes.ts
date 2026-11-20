export const BONUS_INDICACAO = 10;
export type StatusIndicacao = "aguardando" | "liberado" | "pago";
/** Bônus só libera depois que a 1ª cobrança de juros do indicado foi paga; o Pix é feito à mão pelo credor. */
export function statusIndicacao(cobrancas: { mes_referencia: string; status: string }[], pagoEm: string | null): StatusIndicacao {
  if (pagoEm) return "pago";
  const primeira = [...cobrancas].sort((a, b) => a.mes_referencia.localeCompare(b.mes_referencia))[0];
  return primeira?.status === "pago" ? "liberado" : "aguardando";
}
export const ROTULO_INDICACAO: Record<StatusIndicacao, string> = {
  aguardando: "Contrato fechado — aguardando 1ª cobrança",
  liberado: "R$ 10 liberado",
  pago: "R$ 10 pago",
};
