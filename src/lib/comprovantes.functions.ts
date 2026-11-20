import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FORMAS_PAGAMENTO } from "./areaCliente";

/** Comprovantes enviados pelos clientes do credor logado (leitura pela RLS do próprio credor). */
export const listarComprovantes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = context.supabase;
    const { data, error } = await sb.from("comprovantes_pagamento")
      .select("id, cliente_id, emprestimo_id, cobranca_id, valor_juros, valor_amortizacao, data_pagamento, forma, caminho, nome_arquivo, status, motivo_recusa, created_at, revisado_em, dados_lidos")
      .order("created_at", { ascending: false }).limit(200);
    if (error) throw new Error("Não foi possível carregar os comprovantes.");
    const linhas = data ?? [];
    if (!linhas.length) return [];
    const uniq = (xs: string[]) => [...new Set(xs)];
    const [cli, emp, cob] = await Promise.all([
      sb.from("clientes").select("id, nome").in("id", uniq(linhas.map((l) => l.cliente_id))),
      sb.from("emprestimos").select("id, valor_principal, taxa_juros_mensal, data_emprestimo").in("id", uniq(linhas.map((l) => l.emprestimo_id))),
      sb.from("cobrancas_juros").select("id, mes_referencia, valor_previsto, data_vencimento, status").in("id", uniq(linhas.flatMap((l) => (l.cobranca_id ? [l.cobranca_id] : [])))),
    ]);
    // Linhas acima já passaram pela RLS do credor; só então assina o arquivo.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return Promise.all(linhas.map(async (l) => {
      const e = emp.data?.find((x) => x.id === l.emprestimo_id);
      const c = cob.data?.find((x) => x.id === l.cobranca_id);
      const url = (await supabaseAdmin.storage.from("documentos").createSignedUrl(l.caminho, 3600)).data?.signedUrl ?? null;
      return {
        id: l.id, status: l.status, motivo: l.motivo_recusa, enviadoEm: l.created_at, revisadoEm: l.revisado_em,
        cliente: cli.data?.find((x) => x.id === l.cliente_id)?.nome ?? "Cliente",
        emprestimo: e ? { valor: Number(e.valor_principal), taxa: Number(e.taxa_juros_mensal), data: e.data_emprestimo } : null,
        cobranca: c ? { mes: c.mes_referencia, previsto: Number(c.valor_previsto), vencimento: c.data_vencimento, status: c.status } : null,
        juros: Number(l.valor_juros), amortizacao: Number(l.valor_amortizacao), data: l.data_pagamento,
        forma: FORMAS_PAGAMENTO[l.forma as keyof typeof FORMAS_PAGAMENTO] ?? l.forma,
        lidos: (l.dados_lidos ?? null) as import("./comprovantePix").DadosComprovante | null,
        arquivo: { nome: l.nome_arquivo, url, pdf: l.caminho.endsWith(".pdf") },
      };
    }));
  });

/** Confirma usando a operação segura de pagamento; repetir não duplica. */
export const confirmarComprovante = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("confirmar_comprovante", { _id: data.id });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const recusarComprovante = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), motivo: z.string().max(500).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("recusar_comprovante", { _id: data.id, _motivo: data.motivo });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
