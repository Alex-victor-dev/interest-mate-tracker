import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell, StatusBadge } from "@/components/AppShell";
import { PagamentoDialog } from "@/components/PagamentoDialog";
import { useClientes, useCobrancas, useEmprestimos, useSincronizacao } from "@/hooks/useDados";
import { useProtegido } from "@/hooks/useAuth";
import {
  brl,
  brlCompact,
  dataBR,
  hojeISO,
  mesAtual,
  nomeMes,
  somaMeses,
  statusCobranca,
  type Cobranca,
} from "@/lib/finance";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Painel de Empréstimos e Juros — CrediFlux" },
      {
        name: "description",
        content:
          "Acompanhe principal emprestado, juros recebidos e previstos no mês, valores em atraso e próximos vencimentos.",
      },
      { property: "og:title", content: "Painel de Empréstimos e Juros — CrediFlux" },
      {
        property: "og:description",
        content: "Principal ativo, juros do mês, atrasos e próximos vencimentos em um só painel.",
      },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { session, carregando } = useProtegido();
  const ativo = !!session;
  useSincronizacao(ativo);
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const [cobrancaAberta, setCobrancaAberta] = useState<Cobranca | null>(null);

  const hoje = hojeISO();
  const mes = mesAtual();

  const dados = useMemo(() => {
    const emp = emprestimos.data ?? [];
    const cob = cobrancas.data ?? [];
    const nomePorEmprestimo = new Map(
      emp.map((e) => [
        e.id,
        (clientes.data ?? []).find((c) => c.id === e.cliente_id)?.nome ?? "Cliente",
      ]),
    );

    const principalAtivo = emp
      .filter((e) => e.status === "ativo")
      .reduce((s, e) => s + e.valor_principal, 0);

    const doMes = cob.filter((c) => c.mes_referencia === mes);
    const recebidoMes = doMes.reduce((s, c) => s + (c.valor_pago ?? 0), 0);
    const previstoMes = doMes.reduce((s, c) => s + c.valor_previsto, 0);
    const atraso = cob
      .filter((c) => statusCobranca(c, hoje) === "atrasado")
      .reduce((s, c) => s + c.valor_previsto, 0);

    const proximos = cob
      .filter((c) => statusCobranca(c, hoje) !== "pago")
      .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
      .slice(0, 6);

    const meses = Array.from({ length: 6 }, (_, i) => somaMeses(mes, i - 5));
    const grafico = meses.map((m) => ({
      mes: m,
      total: cob
        .filter((c) => c.data_pagamento && c.data_pagamento.slice(0, 7) === m.slice(0, 7))
        .reduce((s, c) => s + (c.valor_pago ?? 0), 0),
    }));
    const maximo = Math.max(...grafico.map((g) => g.total), 1);

    const porCliente = (clientes.data ?? [])
      .map((c) => {
        const meusEmp = emp.filter((e) => e.cliente_id === c.id);
        const idsAtivos = meusEmp.filter((e) => e.status === "ativo").map((e) => e.id);
        const principal = meusEmp
          .filter((e) => e.status === "ativo")
          .reduce((s, e) => s + e.valor_principal, 0);
        const jurosRecebidos = cob
          .filter((x) => meusEmp.some((e) => e.id === x.emprestimo_id))
          .reduce((s, x) => s + (x.valor_pago ?? 0), 0);
        return { cliente: c, principal, jurosRecebidos, ativos: idsAtivos.length };
      })
      .sort((a, b) => b.principal - a.principal)
      .slice(0, 5);

    return {
      principalAtivo,
      recebidoMes,
      previstoMes,
      atraso,
      proximos,
      grafico,
      maximo,
      porCliente,
      nomePorEmprestimo,
    };
  }, [emprestimos.data, cobrancas.data, clientes.data, hoje, mes]);

  if (carregando || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-xs text-muted-foreground">Carregando…</p>
      </div>
    );
  }

  return (
    <AppShell titulo="CrediFlux" subtitulo="Gestão de Empréstimos">
      <div className="grid grid-cols-2 gap-3">
        <Kpi rotulo="Principal Ativo" valor={brlCompact(dados.principalAtivo)} />
        <Kpi
          rotulo="Juros Recebidos"
          valor={brlCompact(dados.recebidoMes)}
          className="text-success"
        />
        <Kpi rotulo="Previsto Mês" valor={brlCompact(dados.previstoMes)} className="text-primary" />
        <Kpi
          rotulo="Em Atraso"
          valor={brlCompact(dados.atraso)}
          className="text-destructive"
          destaque
        />
      </div>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-sm font-bold">Próximos Vencimentos</h2>
          <Link
            to="/emprestimos"
            search={{ novo: undefined }}
            className="text-[10px] font-medium text-primary"
          >
            Ver Todos
          </Link>
        </div>

        {dados.proximos.length === 0 ? (
          <Vazio texto="Nenhuma cobrança de juros em aberto." />
        ) : (
          <div className="space-y-3">
            {dados.proximos.map((c) => {
              const status = statusCobranca(c, hoje);
              return (
                <div
                  key={c.id}
                  className={`rounded-xl border border-border bg-card p-4 shadow-sm border-l-4 ${
                    status === "atrasado" ? "border-l-destructive" : "border-l-warning"
                  }`}
                >
                  <div className="flex justify-between">
                    <div>
                      <h3 className="text-sm font-semibold">
                        {dados.nomePorEmprestimo.get(c.emprestimo_id)}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {status === "atrasado" ? "Venceu em " : "Vence em "}
                        {dataBR(c.data_vencimento)} · ref. {nomeMes(c.mes_referencia)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-bold ${status === "atrasado" ? "text-destructive" : ""}`}
                      >
                        {brl(c.valor_previsto)}
                      </p>
                      <StatusBadge status={status} />
                    </div>
                  </div>
                  <button
                    onClick={() => setCobrancaAberta(c)}
                    className="mt-3 w-full rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground"
                  >
                    Baixar Pagamento
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-sm font-bold">Clientes Ativos</h2>
          <Link to="/clientes" className="text-[10px] font-medium text-primary">
            Adicionar Novo
          </Link>
        </div>
        {dados.porCliente.length === 0 ? (
          <Vazio texto="Cadastre um cliente para começar." />
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border bg-card">
            {dados.porCliente.map(({ cliente, principal, jurosRecebidos }) => (
              <div key={cliente.id} className="flex items-center gap-3 p-3">
                <div className="grid size-10 place-items-center rounded-lg border border-border bg-muted text-xs font-bold text-muted-foreground">
                  {cliente.nome.slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">{cliente.nome}</p>
                  <p className="text-[10px] text-muted-foreground">
                    Principal ativo: {brlCompact(principal)}
                  </p>
                </div>
                <p className="text-[10px] font-semibold text-success">
                  + {brl(jurosRecebidos)} recebidos
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <h3 className="mb-4 text-xs font-bold">Juros Recebidos (últimos 6 meses)</h3>
        <div className="flex h-24 items-end justify-between gap-2 px-2">
          {dados.grafico.map((g, i) => (
            <div key={g.mes} className="flex flex-1 flex-col items-center gap-2">
              <div
                className={`w-full rounded-t-md ${
                  i === dados.grafico.length - 1 ? "bg-primary" : "bg-primary/40"
                }`}
                style={{ height: `${Math.max((g.total / dados.maximo) * 100, 3)}%` }}
                title={brl(g.total)}
              />
              <span
                className={`text-[8px] font-medium ${
                  i === dados.grafico.length - 1
                    ? "font-bold text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {nomeMes(g.mes)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <PagamentoDialog
        cobranca={cobrancaAberta}
        onFechar={() => setCobrancaAberta(null)}
        onSucesso={() => toast.success("Pagamento de juros registrado")}
      />
    </AppShell>
  );
}

function Kpi({
  rotulo,
  valor,
  className = "",
  destaque = false,
}: {
  rotulo: string;
  valor: string;
  className?: string;
  destaque?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border bg-card p-4 shadow-sm ${
        destaque ? "border-dashed border-destructive/20" : "border-border"
      }`}
    >
      <p
        className={`mb-1 text-[10px] font-semibold uppercase tracking-wider ${
          destaque ? "text-destructive/80" : "text-muted-foreground"
        }`}
      >
        {rotulo}
      </p>
      <p className={`text-lg font-bold ${className}`}>{valor}</p>
    </div>
  );
}

function Vazio({ texto }: { texto: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
      {texto}
    </div>
  );
}
