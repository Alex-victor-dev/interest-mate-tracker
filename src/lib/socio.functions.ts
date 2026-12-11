import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { divisaoDoPeriodo, jurosPeriodoPagosPorInteiro } from "./baseJuros";

const proximoMes = (hoje: string) => {
  const [y, m] = hoje.split("-").map(Number);
  const t = (y ?? 0) * 12 + (m ?? 1);
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`;
};

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dividirCapitalSocio, origemCapitalSchema } from "@/lib/capitalSocio";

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
  status: "ativo" | "quitado" | "renegociado";
  atrasado: boolean;
  dias_atraso: number;
  recebido_socio: number;
  responsavel_nome: string;
  responsavel_telefone: string | null;
  origem_socio_id: string | null;
  origem_socio_nome: string | null;
  origem_taxa: number;
  juros_origem_mes: number;
  juros_seus_mes: number;
  repassado: boolean;
};

/** Painel do sócio: só os empréstimos feitos com o dinheiro dele (nome do cliente e valores). */
export const painelSocio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: socios, error: erroSocios } = await db.from("socios").select("id, nome, user_id").eq("socio_user_id", context.userId);
    if (erroSocios) throw new Error("Não foi possível carregar seus vínculos de sócio.");
    const primeiroSocio = socios?.[0];
    if (!socios || !primeiroSocio) return { socio: false as const, nome: "", linhas: [] as LinhaSocio[], vinculos: [] as { id: string; credor_user_id: string; responsavel: string }[] };
    const { data: emps } = await db
      .from("emprestimos")
      .select("id, cliente_id, socio_id, valor_principal, taxa_juros_mensal, taxa_socio, data_emprestimo, dia_vencimento, status, renegociado_em, base_juros, tipo_participacao_socio")
      .in("socio_id", socios.map((s) => s.id))
      .order("data_emprestimo", { ascending: false });
    // Capital repassado: o credor vinculou este sócio como origem de um empréstimo que ele recebe de outro responsável.
    const ids_vinculos = socios.map((s) => s.id);
    const { data: repassadas } = await db.from("socio_capital_origem").select("emprestimo_id, socio_id, taxa_socio, tipo_participacao").in("socio_id", ids_vinculos);
    const viaRepasse = new Map((repassadas ?? []).map((r) => [r.emprestimo_id, r]));
    const diretos = emps ?? [];
    const faltantes = [...viaRepasse.keys()].filter((id) => !diretos.some((e) => e.id === id));
    const { data: empsRepasse } = faltantes.length
      ? await db.from("emprestimos").select("id, cliente_id, socio_id, valor_principal, taxa_juros_mensal, taxa_socio, data_emprestimo, dia_vencimento, status, renegociado_em, base_juros, tipo_participacao_socio").in("id", faltantes)
      : { data: [] };
    const lista = [...diretos, ...(empsRepasse ?? []).map((e) => {
      const r = viaRepasse.get(e.id)!;
      return { ...e, socio_id: r.socio_id, taxa_socio: Math.min(Number(r.taxa_socio), Number(e.taxa_socio) || 0), tipo_participacao_socio: r.tipo_participacao, repassado: true };
    })];
    const ids = lista.map((e) => e.id);
    const [{ data: clientes }, { data: cobs }, { data: amortRaw }, { data: responsaveis, error: erroContatos }, { data: origens, error: erroOrigens }, { data: meusSocios }] = await Promise.all([
      db.from("clientes").select("id, nome").in("id", lista.map((e) => e.cliente_id).concat("00000000-0000-0000-0000-000000000000")),
      db.from("cobrancas_juros").select("emprestimo_id, mes_referencia, valor_previsto, data_vencimento, data_pagamento, valor_pago").is("substituida_acordo_id",null).in("emprestimo_id", ids.concat("00000000-0000-0000-0000-000000000000")),
      db.from("pagamento_partes").select("emprestimo_id, valor, mes_referencia").eq("tipo", "principal").in("emprestimo_id", ids.concat("00000000-0000-0000-0000-000000000000")),
      db.from("credor_perfil").select("user_id, nome, telefone").in("user_id", [...new Set(socios.map((s) => s.user_id))]),
      db.from("socio_capital_origem").select("emprestimo_id, socio_id, taxa_socio").eq("user_id", context.userId).in("emprestimo_id", ids.concat("00000000-0000-0000-0000-000000000000")),
      context.supabase.from("socios").select("id, nome").eq("user_id", context.userId),
    ]);
    if (erroContatos) throw new Error("Não foi possível carregar o contato dos responsáveis.");
    if (erroOrigens) throw new Error("Não foi possível carregar a origem do capital.");
    const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
    const linhas: LinhaSocio[] = lista.map((e) => {
      const valor = Number(e.valor_principal);
      const taxaTotal = Number(e.taxa_juros_mensal);
      const taxaSocio = Math.min(Number(e.taxa_socio) || 0, taxaTotal);
      const minhas = (cobs ?? []).filter((c) => c.emprestimo_id === e.id);
      const abertas = minhas.filter((c) => !c.data_pagamento && c.data_vencimento < hoje).map((c) => c.data_vencimento).sort();
      const dias = abertas[0] ? Math.round((Date.parse(hoje) - Date.parse(abertas[0])) / 86400000) : 0;
      const amort = (amortRaw ?? []).map((a) => ({ ...a, valor: Number(a.valor) }));
      const base = { id: e.id, valor_principal: valor, taxa_juros_mensal: taxaTotal, base_juros: e.base_juros, socio_id: e.socio_id, taxa_socio: taxaSocio, tipo_participacao_socio: e.tipo_participacao_socio };
      const jurosSocio = divisaoDoPeriodo(base, amort, proximoMes(hoje)).socio;
      // Parte do sócio só conta nos períodos com juros pagos por inteiro; atraso fica só com o credor.
      const recebidoSocio = minhas
        .filter((c) => jurosPeriodoPagosPorInteiro({ data_pagamento: c.data_pagamento, valor_pago: c.valor_pago === null ? null : Number(c.valor_pago), valor_previsto: Number(c.valor_previsto) }))
        .reduce((t, c) => t + Math.min(divisaoDoPeriodo(base, amort, c.mes_referencia).socio, Number(c.valor_previsto)), 0);
      const vinculo = socios.find((s) => s.id === e.socio_id);
      const responsavel = responsaveis?.find((r) => r.user_id === vinculo?.user_id);
      const repassado = "repassado" in e;
      const origem = repassado ? undefined : origens?.find((o) => o.emprestimo_id === e.id);
      const taxaOrigem = Math.min(Number(origem?.taxa_socio ?? 0), taxaSocio);
      const divisao = dividirCapitalSocio(valor, taxaSocio, taxaOrigem, !!origem);
      return {
        id: e.id,
        cliente: clientes?.find((c) => c.id === e.cliente_id)?.nome ?? "—",
        valor,
        taxa_total: taxaTotal,
        taxa_socio: taxaSocio,
        juros_socio_mes: e.renegociado_em ? 0 : jurosSocio,
        data_emprestimo: e.data_emprestimo,
        dia_vencimento: e.dia_vencimento,
        status: e.renegociado_em ? "renegociado" : e.status as "ativo" | "quitado",
        atrasado: !e.renegociado_em && e.status === "ativo" && abertas.length > 0,
        dias_atraso: e.status === "ativo" ? dias : 0,
        recebido_socio: Math.round(recebidoSocio * 100) / 100,
        responsavel_nome: responsavel?.nome ?? "Responsável",
        responsavel_telefone: responsavel?.telefone ?? null,
        origem_socio_id: origem?.socio_id ?? null,
        origem_socio_nome: meusSocios?.find((s) => s.id === origem?.socio_id)?.nome ?? null,
        origem_taxa: taxaOrigem,
        juros_origem_mes: divisao.socio,
        juros_seus_mes: divisao.seu,
        repassado,
      };
    });
    const vinculos = socios.map((s) => ({ id: s.id, credor_user_id: s.user_id, responsavel: responsaveis?.find((r) => r.user_id === s.user_id)?.nome ?? "Responsável" }));
    return { socio: true as const, nome: primeiroSocio.nome, linhas, vinculos };
  });

export const salvarOrigemCapital = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(origemCapitalSchema)
  .handler(async ({ data, context }) => {
    const { data: vinculos, error: erroVinculos } = await context.supabase.from("socios").select("id").eq("socio_user_id", context.userId);
    if (erroVinculos || !vinculos?.length) throw new Error("Você não tem acesso a esse empréstimo.");
    if (data.socio_id) {
      const { data: dono } = await context.supabase.from("socios").select("id").eq("id", data.socio_id).eq("user_id", context.userId).maybeSingle();
      if (!dono) throw new Error("Escolha um sócio do seu cadastro.");
    }
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: emp } = await db.from("emprestimos").select("id, valor_principal, taxa_socio, taxa_juros_mensal").eq("id", data.emprestimo_id).in("socio_id", vinculos.map((s) => s.id)).maybeSingle();
    if (!emp) throw new Error("Você não tem acesso a esse empréstimo.");
    dividirCapitalSocio(Number(emp.valor_principal), Math.min(Number(emp.taxa_socio ?? 0), Number(emp.taxa_juros_mensal)), data.taxa_socio, !!data.socio_id);
    const resultado = data.socio_id
      ? await db.from("socio_capital_origem").upsert({ user_id: context.userId, ...data, socio_id: data.socio_id }, { onConflict: "user_id,emprestimo_id" })
      : await db.from("socio_capital_origem").delete().eq("user_id", context.userId).eq("emprestimo_id", data.emprestimo_id);
    if (resultado.error) throw new Error("Não foi possível salvar a origem do capital.");
    return { ok: true };
  });
