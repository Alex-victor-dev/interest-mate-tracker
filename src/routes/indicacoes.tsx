import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { dataBR } from "@/lib/finance";
import { ROTULO_INDICACAO, statusIndicacao } from "@/lib/indicacoes";

export const Route = createFileRoute("/indicacoes")({
  head: () => ({
    meta: [
      { title: "Indicações — Meu Controle de Empréstimos" },
      { name: "description", content: "Acompanhe as indicações dos seus clientes e os bônus de R$ 10 a pagar." },
      { property: "og:title", content: "Indicações — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Bônus de indicação liberado após a 1ª cobrança paga." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: IndicacoesPage,
});

const sel = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";

function IndicacoesPage() {
  const qc = useQueryClient();
  const { session, carregando } = useProtegido();
  const dados = useQuery({
    enabled: !!session,
    queryKey: ["indicacoes"],
    queryFn: async () => {
      const [c, e] = await Promise.all([
        supabase.from("clientes").select("id, nome").order("nome"),
        supabase.from("emprestimos").select("id, cliente_id, valor_principal, data_emprestimo, indicador_cliente_id, bonus_indicacao_pago_em, cobrancas_juros(mes_referencia, status)").order("data_emprestimo", { ascending: false }),
      ]);
      return { clientes: c.data ?? [], emps: e.data ?? [] };
    },
  });
  const [emp, setEmp] = useState("");
  const [ind, setInd] = useState("");
  const nome = (id: string | null) => dados.data?.clientes.find((c) => c.id === id)?.nome ?? "—";
  const atualizar = async (id: string, campos: { indicador_cliente_id?: string | null; bonus_indicacao_pago_em?: string | null }) => {
    const { error } = await supabase.from("emprestimos").update(campos).eq("id", id);
    if (error) toast.error(error.message.includes("si mesmo") ? "O cliente não pode indicar a si mesmo." : "Não foi possível salvar.");
    else toast.success("Salvo.");
    qc.invalidateQueries({ queryKey: ["indicacoes"] });
  };
  const lista = (dados.data?.emps ?? []).filter((e) => e.indicador_cliente_id);
  const semInd = (dados.data?.emps ?? []).filter((e) => !e.indicador_cliente_id);

  if (carregando || !session || dados.isLoading) return <Carregando />;
  return (
    <AppShell titulo="Indicações" subtitulo="R$ 10 por indicação, liberado após a 1ª cobrança paga">
      <div className="mx-auto max-w-4xl space-y-5 p-4">
        <section className="space-y-2 rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold">Vincular empréstimo a quem indicou</h2>
          <select value={emp} onChange={(e) => setEmp(e.target.value)} className={sel}>
            <option value="">Empréstimo do indicado…</option>
            {semInd.map((e) => <option key={e.id} value={e.id}>{nome(e.cliente_id)} · {dataBR(e.data_emprestimo)}</option>)}
          </select>
          <select value={ind} onChange={(e) => setInd(e.target.value)} className={sel}>
            <option value="">Cliente que indicou…</option>
            {(dados.data?.clientes ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button disabled={!emp || !ind} onClick={() => atualizar(emp, { indicador_cliente_id: ind }).then(() => { setEmp(""); setInd(""); })} className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">Vincular</button>
        </section>
        <section className="divide-y divide-border rounded-xl border border-border bg-card">
          {lista.length === 0 && <p className="p-4 text-xs text-muted-foreground">Nenhuma indicação vinculada.</p>}
          {lista.map((e) => {
            const st = statusIndicacao(e.cobrancas_juros ?? [], e.bonus_indicacao_pago_em);
            return (
              <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-medium">{nome(e.indicador_cliente_id)} indicou {nome(e.cliente_id)}</p>
                  <p className={`text-xs ${st === "liberado" ? "font-semibold text-primary" : "text-muted-foreground"}`}>{ROTULO_INDICACAO[st]}</p>
                </div>
                <div className="flex gap-2">
                  {st === "liberado" && <button onClick={() => atualizar(e.id, { bonus_indicacao_pago_em: new Date().toISOString() })} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">Marcar como pago</button>}
                  {st !== "pago" && <button onClick={() => atualizar(e.id, { indicador_cliente_id: null })} className="rounded-lg border border-border px-3 py-1.5 text-xs">Desvincular</button>}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </AppShell>
  );
}
