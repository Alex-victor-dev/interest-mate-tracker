import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { criarAcordoAgrupadoSchema, divisaoParcelaAcordo } from "./acordos";

export const listarAcordos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ pagina: z.number().int().min(1).max(10000) }).parse(v))
  .handler(async ({ context, data }) => {
    // Eight agreements contain at most 960 installments, below the API row cap.
    const a = await context.supabase.from("acordos").select("*", { count: "exact" }).eq("user_id", context.userId).order("created_at", { ascending: false }).order("id").range((data.pagina-1)*8, data.pagina*8-1);
    if (a.error) throw new Error("Não foi possível carregar os acordos.");
    const ids = (a.data ?? []).map(x => x.id);
    const vinculos = await context.supabase.from("acordo_origens").select("*").eq("user_id", context.userId).in("acordo_id", ids).limit(160);
    if (vinculos.error) throw new Error("Não foi possível carregar as origens dos acordos.");
    const emprestimos = [...new Set([...(vinculos.data ?? []).map(x => x.emprestimo_id), ...(a.data ?? []).map(x => x.emprestimo_id)])];
    const p = await context.supabase.from("acordo_parcelas").select("*").eq("user_id", context.userId).in("acordo_id", ids).order("numero").limit(960);
    const [r, origens] = await Promise.all([
      context.supabase.from("acordo_recebimentos").select("*").eq("user_id", context.userId).in("parcela_id", (p.data ?? []).map(x => x.id)).order("created_at", { ascending: false }).limit(500),
      context.supabase.from("cobrancas_juros").select("id,emprestimo_id,substituida_acordo_id,data_vencimento,valor_previsto,valor_pago,data_pagamento").eq("user_id", context.userId).in("emprestimo_id", emprestimos).order("data_vencimento", {ascending:false}).limit(500),
    ]);
    if (p.error || r.error || origens.error) throw new Error("Não foi possível carregar os acordos.");
    return { acordos: a.data ?? [], parcelas: p.data ?? [], recebimentos: r.data ?? [], origens: origens.data ?? [], vinculos: vinculos.data ?? [], total: a.count ?? 0 };
  });

export const criarAcordo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => criarAcordoAgrupadoSchema.parse(v))
  .handler(async ({ data, context }) => {
    const { data: id, error } = await context.supabase.rpc("criar_acordo_agrupado", {
      _origens: data.origens, _montante: data.montante, _taxa: data.taxa,
      _quantidade: data.quantidade, _primeiro: data.primeiro, _motivo: data.motivo,
      _chave: data.chave,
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

/** Only the linked investor's own capital and interest are returned, never other shares. */
export const acordosDoSocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ pagina: z.number().int().min(1).max(10000) }).parse(v))
  .handler(async ({ context, data }) => {
    const links = await context.supabase.from("socios").select("id").eq("socio_user_id",context.userId);
    if (links.error) throw new Error("Não foi possível carregar seus vínculos.");
    if (!links.data?.length) return { linhas: [], total: 0 };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const os = await db.from("acordo_origens").select("*",{count:"exact"}).in("socio_id",links.data.map(s=>s.id)).order("acordo_id").order("emprestimo_id").range((data.pagina-1)*8,data.pagina*8-1);
    if (os.error) throw new Error("Não foi possível carregar seus acordos.");
    const ids = [...new Set((os.data ?? []).map(o=>o.acordo_id))];
    if (!ids.length) return { linhas: [], total: os.count ?? 0 };
    const [as, ps, todas] = await Promise.all([
      db.from("acordos").select("id,montante,quantidade,status").in("id",ids).limit(8),
      db.from("acordo_parcelas").select("*").in("acordo_id",ids).order("numero").limit(960),
      db.from("acordo_origens").select("*").in("acordo_id",ids).limit(160),
    ]);
    if (as.error || ps.error || todas.error) throw new Error("Não foi possível carregar as parcelas.");
    return { total: os.count ?? 0, linhas: (os.data ?? []).map(o=>{
      const a = as.data?.find(a=>a.id===o.acordo_id);
      return { contrato:o.emprestimo_id, quantidade:a?.quantidade ?? 0, status:a?.status ?? "ativo", taxa:o.taxa_socio ?? 0, capital:o.capital_socio ?? 0,
        parcelas:(ps.data ?? []).filter(p=>p.acordo_id===o.acordo_id).map(p=>{
          const s = divisaoParcelaAcordo(Number(a?.montante ?? 1),p,(todas.data ?? []).filter(x=>x.acordo_id===o.acordo_id)).find(x=>x.emprestimo_id===o.emprestimo_id);
          return { numero:p.numero,vencimento:p.vencimento,capitalPrevisto:s?.capitalPrevisto ?? 0,jurosPrevistos:s?.jurosPrevistos ?? 0,capitalRecebido:s?.capitalRecebido ?? 0,jurosRecebidos:s?.jurosRecebidos ?? 0,saldo:s?.saldoRestante ?? 0 };
        }),
      };
    }) };
  });