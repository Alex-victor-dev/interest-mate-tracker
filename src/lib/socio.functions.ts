import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Pessoa logada aceita o convite de sócio pelo link do credor. */
export const aceitarConvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ token: z.string().regex(/^[a-f0-9]{20,64}$/) }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: s } = await db
      .from("socios")
      .select("id, user_id, socio_user_id")
      .eq("convite_token", data.token)
      .maybeSingle();
    if (!s) throw new Error("Convite inválido ou cancelado.");
    if (s.user_id === context.userId) throw new Error("Este é o seu próprio convite. Envie o link para o sócio.");
    if (s.socio_user_id && s.socio_user_id !== context.userId)
      throw new Error("Este convite já foi usado por outra conta.");
    if (!s.socio_user_id) {
      const { error } = await db.from("socios").update({ socio_user_id: context.userId }).eq("id", s.id).is("socio_user_id", null);
      if (error) throw new Error("Não foi possível aceitar o convite.");
    }
    return { ok: true };
  });

export type LinhaSocio = {
  id: string;
  cliente: string;
  valor: number;
  taxa_total: number;
  taxa_socio: number;
  juros_socio_mes: number;
  data_emprestimo: string;
  dia_vencimento: number;
  status: "ativo" | "quitado";
  atrasado: boolean;
  dias_atraso: number;
  recebido_socio: number;
};

/** Painel do sócio: só os empréstimos feitos com o dinheiro dele (nome do cliente e valores). */
export const painelSocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: socios } = await db.from("socios").select("id, nome").eq("socio_user_id", context.userId);
    if (!socios?.length) return { socio: false as const, nome: "", linhas: [] as LinhaSocio[] };
    const { data: emps } = await db
      .from("emprestimos")
      .select("id, cliente_id, valor_principal, taxa_juros_mensal, taxa_socio, data_emprestimo, dia_vencimento, status")
      .in("socio_id", socios.map((s) => s.id))
      .order("data_emprestimo", { ascending: false });
    const lista = emps ?? [];
    const ids = lista.map((e) => e.id);
    const [{ data: clientes }, { data: cobs }] = await Promise.all([
      db.from("clientes").select("id, nome").in("id", lista.map((e) => e.cliente_id).concat("00000000-0000-0000-0000-000000000000")),
      db.from("cobrancas_juros").select("emprestimo_id, data_vencimento, data_pagamento, valor_pago").in("emprestimo_id", ids.concat("00000000-0000-0000-0000-000000000000")),
    ]);
    const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
    const linhas: LinhaSocio[] = lista.map((e) => {
      const valor = Number(e.valor_principal);
      const taxaTotal = Number(e.taxa_juros_mensal);
      const taxaSocio = Math.min(Number(e.taxa_socio) || 0, taxaTotal);
      const minhas = (cobs ?? []).filter((c) => c.emprestimo_id === e.id);
      const abertas = minhas.filter((c) => !c.data_pagamento && c.data_vencimento < hoje).map((c) => c.data_vencimento).sort();
      const dias = abertas[0] ? Math.round((Date.parse(hoje) - Date.parse(abertas[0])) / 86400000) : 0;
      const pagas = minhas.filter((c) => c.data_pagamento).length;
      const jurosSocio = Math.round(valor * (taxaSocio / 100) * 100) / 100;
      return {
        id: e.id,
        cliente: clientes?.find((c) => c.id === e.cliente_id)?.nome ?? "—",
        valor,
        taxa_total: taxaTotal,
        taxa_socio: taxaSocio,
        juros_socio_mes: jurosSocio,
        data_emprestimo: e.data_emprestimo,
        dia_vencimento: e.dia_vencimento,
        status: e.status as "ativo" | "quitado",
        atrasado: e.status === "ativo" && abertas.length > 0,
        dias_atraso: e.status === "ativo" ? dias : 0,
        recebido_socio: Math.round(pagas * jurosSocio * 100) / 100,
      };
    });
    return { socio: true as const, nome: socios[0]!.nome, linhas };
  });
