import { z } from "zod";

export const origemCapitalSchema = z.object({
  emprestimo_id: z.string().uuid(),
  socio_id: z.string().uuid().nullable(),
  taxa_socio: z.number().finite().min(0),
});

export function dividirCapitalSocio(valor: number, taxaRecebida: number, taxaOrigem: number, temSocio: boolean) {
  if (taxaOrigem < 0 || taxaOrigem > taxaRecebida) throw new Error("A taxa do seu sócio não pode ultrapassar a taxa que você recebe.");
  const total = Math.round(valor * taxaRecebida) / 100;
  const socio = temSocio ? Math.round(valor * taxaOrigem) / 100 : 0;
  return { total, socio, seu: Math.round((total - socio) * 100) / 100 };
}