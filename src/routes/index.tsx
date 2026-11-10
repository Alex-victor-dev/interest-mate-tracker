import { createFileRoute, Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { useState } from "react";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { PagamentoDialog } from "@/components/PagamentoDialog";
import { useProtegido } from "@/hooks/useAuth";
import { useClientes, useCobrancas, useEmprestimos, useInvalidarTudo, useSincronizacao } from "@/hooks/useDados";
import { brl, dataBR, hojeISO, mesAtual, nomeMes, somaMeses, statusCobranca, type Cobranca } from "@/lib/finance";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Painel — Meu Controle de Empréstimos" },
      { name: "description", content: "Resumo de clientes, valores emprestados, recebidos, em aberto e vencidos." },
      { property: "og:title", content: "Painel — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Resumo financeiro dos seus empréstimos pessoais." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Painel,
});

function Painel() {
  const { session, carregando } = useProtegido();
  const [pagando, setPagando] = useState<{ cobranca: Cobranca; nome: string } | null>(null);
  const ativo = !!session;
  useSincronizacao(ativo);
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const invalidar = useInvalidarTudo();

  if (carregando || !session) return <Carregando />;
  if (clientes.isLoading || emprestimos.isLoading || cobrancas.isLoading) return <Carregando />;

  const emps = emprestimos.data ?? [];
  const cobs = cobrancas.data ?? [];
  const nomeDe = (emprestimoId: string) => {
    const emp = emps.find((e) => e.id === emprestimoId);
    return emp ? ((clientes.data ?? []).find((c) => c.id === emp.cliente_id)?.nome ?? "—") : "—";
  };

  const mes = mesAtual();
  const principalAtivo = emps.filter((e) => e.status === "ativo").reduce((s, e) => s + e.valor_principal, 0);
  const recebidoMes = cobs
    .filter((c) => c.data_pagamento?.startsWith(mes.slice(0, 7)))
    .reduce((s, c) => s + (c.valor_pago ?? 0), 0);
  const previstoMes = cobs.filter((c) => c.mes_referencia === mes).reduce((s, c) => s + c.valor_previsto, 0);
  const atrasadas = cobs.filter((c) => statusCobranca(c) === "atrasado");
  const totalAtraso = atrasadas.reduce((s, c) => s + c.valor_previsto, 0);

  const kpis = [
    { rotulo: "Clientes", valor: String((clientes.data ?? []).length) },
    { rotulo: "Empréstimos", valor: String(emps.length) },
    { rotulo: "Principal ativo", valor: brl(principalAtivo) },
    { rotulo: "Juros recebidos no mês", valor: brl(recebidoMes), cor: "text-success" },
    { rotulo: "Juros previstos no mês", valor: brl(previstoMes) },
    { rotulo: "Em atraso", valor: brl(totalAtraso), cor: "text-destructive" },
  ];

  // Próximos vencimentos: cobranças não pagas, da mais urgente para a mais distante.
  const proximos = cobs
    .filter((c) => statusCobranca(c) !== "pago")
    .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
    .slice(0, 6);

  // Juros recebidos por mês (últimos 6 meses).
  const meses = Array.from({ length: 6 }, (_, i) => somaMeses(mes, i - 5));
  const porMes = meses.map((m) => ({
    mes: m,
    total: cobs
      .filter((c) => c.data_pagamento?.startsWith(m.slice(0, 7)))
      .reduce((s, c) => s + (c.valor_pago ?? 0), 0),
  }));
  const maior = Math.max(...porMes.map((p) => p.total), 1);

  return (
    <AppShell titulo="Painel" subtitulo="Visão geral dos empréstimos">
      <Link
        to="/importar"
        className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground"
      >
        <FileUp className="size-4" /> Importar promissória (PDF)
      </Link>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.rotulo} className="rounded-xl border border-border bg-card p-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{k.rotulo}</p>
            <p className={`mt-1 text-xl font-bold ${k.cor ?? ""}`}>{k.valor}</p>
          </div>
        ))}
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Próximos vencimentos</h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {proximos.length === 0 && (
            <p className="p-4 text-xs text-muted-foreground">Nenhuma cobrança em aberto.</p>
          )}
          {proximos.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{nomeDe(c.emprestimo_id)}</p>
                <p className="text-[11px] text-muted-foreground">
                  Vence {dataBR(c.data_vencimento)}
                  {c.data_vencimento < hojeISO() ? " (vencido)" : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <p className="text-sm font-semibold">{brl(c.valor_previsto)}</p>
                  <StatusBadge status={statusCobranca(c)} />
                </div>
                <button
                  onClick={() => setPagando({ cobranca: c, nome: nomeDe(c.emprestimo_id) })}
                  className="rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-primary-foreground"
                >
                  Pagar
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Juros recebidos por mês</h2>
        <div className="flex h-36 items-end gap-2 rounded-xl border border-border bg-card p-4">
          {porMes.map((p) => (
            <div key={p.mes} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] font-semibold">{p.total > 0 ? brl(p.total) : ""}</span>
              <div
                className="w-full rounded-t bg-primary"
                style={{ height: `${Math.max((p.total / maior) * 100, p.total > 0 ? 6 : 2)}%` }}
              />
              <span className="text-[10px] text-muted-foreground">{nomeMes(p.mes)}</span>
            </div>
          ))}
        </div>
      </section>

      {pagando && (
        <PagamentoDialog
          cobranca={pagando.cobranca}
          nomeCliente={pagando.nome}
          onFechar={() => setPagando(null)}
          onSalvo={() => {
            setPagando(null);
            invalidar();
          }}
        />
      )}
    </AppShell>
  );
}
