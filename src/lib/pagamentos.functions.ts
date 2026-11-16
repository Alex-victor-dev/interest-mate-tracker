import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { Json } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Etapa 1: operação segura para pagamentos em partes. Ainda não usada pelas telas. */
const parte = z.object({
  tipo: z.enum(["juros_periodo", "juros_atraso", "principal", "desconto", "antecipacao", "credito"]),
  valor: z.number().positive().finite(),
  mes_referencia: z.string().regex(/^\d{4}-\d{2}-01$/).optional(),
});

const registrarSchema = z.object({
  emprestimo_id: z.string().uuid(),
  cobranca_id: z.string().uuid().nullable(),
  data_pagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  partes: z.array(parte).min(1).max(10),
  chave: z.string().min(8).max(100),
  /** Dinheiro realmente recebido; precisa bater com a soma das partes que não são desconto. */
  valor_recebido: z.number().min(0).finite(),
  /** Credor escolheu explicitamente antecipação/crédito. */
  escolha_explicita: z.boolean().default(false),
  observacao: z.string().max(500).optional(),
});

export const registrarPagamentoPartes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => registrarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("registrar_pagamento_partes", {
      _emprestimo_id: data.emprestimo_id,
      _cobranca_id: data.cobranca_id as string,
      _data: data.data_pagamento,
      _partes: data.partes as unknown as Json,
      _chave: data.chave,
      _valor_recebido: data.valor_recebido,
      _escolha_explicita: data.escolha_explicita,
      ...(data.observacao ? { _observacao: data.observacao } : {}),
    });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });

export const estornarPagamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ pagamento_id: z.string().uuid(), motivo: z.string().min(3).max(500) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("estornar_pagamento", {
      _pagamento_id: data.pagamento_id,
      _motivo: data.motivo,
    });
    if (error) throw new Error(error.message);
    return { id: id as string };
  });
