import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { criarAcordoSchema } from "./acordos";

export const listarAcordos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ pagina: z.number().int().min(1).max(10000) }).parse(v))
  .handler(async ({ context, data }) => {
    // Eight agreements contain at most 960 installments, below the API row cap.
    const a = await context.supabase.from("acordos").select("*", { count: "exact" }).eq("user_id", context.userId).order("created_at", { ascending: false }).order("id").range((data.pagina-1)*8, data.pagina*8-1);
    if (a.error) throw new Error("Não foi possível carregar os acordos.");
    const ids = (a.data ?? []).map(x => x.id);
    const p = await context.supabase.from("acordo_parcelas").select("*").eq("user_id", context.userId).in("acordo_id", ids).order("numero").limit(960);
    const [r, origens] = await Promise.all([
      context.supabase.from("acordo_recebimentos").select("*").eq("user_id", context.userId).in("parcela_id", (p.data ?? []).map(x => x.id)).order("created_at", { ascending: false }).limit(500),
      context.supabase.from("cobrancas_juros").select("id,emprestimo_id,substituida_acordo_id,data_vencimento,valor_previsto,valor_pago,data_pagamento").eq("user_id", context.userId).in("emprestimo_id", (a.data ?? []).map(x => x.emprestimo_id)).order("data_vencimento", {ascending:false}).limit(500),
    ]);
    if (p.error || r.error || origens.error) throw new Error("Não foi possível carregar os acordos.");
    return { acordos: a.data ?? [], parcelas: p.data ?? [], recebimentos: r.data ?? [], origens: origens.data ?? [], total: a.count ?? 0 };
  });

export const criarAcordo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => criarAcordoSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("criar_acordo", {
      _emprestimo: data.emprestimo, _montante: data.montante, _taxa: data.taxa,
      _quantidade: data.quantidade, _primeiro: data.primeiro, _motivo: data.motivo,
      _chave: data.chave, _principal_esperado: data.principalEsperado, _juros_esperados: data.jurosEsperados,
    });
    if (error) throw new Error(error.message);
    return { id };
  });

export const receberParcelaAcordo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ parcela: z.string().uuid(), valor: z.number().finite().positive(), data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), chave: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("receber_parcela_acordo", { _parcela: data.parcela, _valor: data.valor, _data: data.data, _chave: data.chave });
    if (error) throw new Error(error.message);
    return { id };
  });