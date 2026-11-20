import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";

import { soDig } from "./formalizacao";
import { LIMITE_POR_DIA, validarSolicitacao } from "./solicitacao";

/** Página pública: cliente pede um empréstimo pelo link do credor. */
export const enviarSolicitacao = createServerFn({ method: "POST" })
  .inputValidator(
    z.object({
      codigo: z.string().uuid(),
      nome: z.string().trim().min(1).max(120),
      telefone: z.string().max(30),
      valor: z.number().finite(),
      ind: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const erro = validarSolicitacao(data);
    if (erro) throw new Error(erro);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: u, error: eu } = await db.auth.admin.getUserById(data.codigo);
    if (eu || !u.user) throw new Error("Link inválido.");
    const telefone = soDig(data.telefone);
    const desde = new Date(Date.now() - 86400000).toISOString();
    const { count } = await db
      .from("solicitacoes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", data.codigo)
      .eq("telefone", telefone)
      .gte("created_at", desde);
    if ((count ?? 0) >= LIMITE_POR_DIA) throw new Error("Você já enviou pedidos hoje. Aguarde o contato.");
    const ip = getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    let indicador: string | null = null;
    if (data.ind) {
      const { data: c } = await db.from("clientes").select("id").eq("id", data.ind).eq("user_id", data.codigo).maybeSingle();
      indicador = c?.id ?? null;
    }
    const { error } = await db.from("solicitacoes").insert({
      indicador_cliente_id: indicador,
      user_id: data.codigo,
      nome: data.nome.trim(),
      telefone,
      valor: data.valor,
      ip,
    });
    if (error) throw new Error("Não foi possível enviar. Tente de novo.");
    return { ok: true };
  });
