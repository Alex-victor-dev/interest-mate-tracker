import { createFileRoute, Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { brl, clientesExemplo, dataBR, emprestimosExemplo, nomeCliente } from "@/lib/exemplos";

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
  if (carregando || !session) return <Carregando />;

  const emp = emprestimosExemplo;
  const total = emp.reduce((s, e) => s + e.valor, 0);
  const recebido = emp.reduce((s, e) => s + e.recebido, 0);
  const vencidos = emp.filter((e) => e.situacao === "vencido");

  const kpis = [
    { rotulo: "Clientes", valor: String(clientesExemplo.length) },
    { rotulo: "Empréstimos", valor: String(emp.length) },
    { rotulo: "Total emprestado", valor: brl(total) },
    { rotulo: "Total recebido", valor: brl(recebido), cor: "text-success" },
    { rotulo: "Em aberto", valor: brl(total - recebido) },
    { rotulo: "Vencidos", valor: String(vencidos.length), cor: "text-destructive" },
  ];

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
        <h2 className="mb-2 text-sm font-semibold">Empréstimos vencidos</h2>
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {vencidos.length === 0 && <p className="p-4 text-xs text-muted-foreground">Nenhum vencido.</p>}
          {vencidos.map((e) => (
            <div key={e.id} className="flex items-center justify-between p-3">
              <div>
                <p className="text-sm font-medium">{nomeCliente(e.clienteId)}</p>
                <p className="text-[11px] text-muted-foreground">Venceu em {dataBR(e.vencimento)}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-destructive">{brl(e.valor - e.recebido)}</p>
                <StatusBadge status={e.situacao} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
