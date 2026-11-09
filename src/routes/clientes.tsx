import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { useState } from "react";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { brl, clientesExemplo, dataBR, emprestimosExemplo } from "@/lib/exemplos";

export const Route = createFileRoute("/clientes")({
  head: () => ({
    meta: [
      { title: "Clientes — Meu Controle de Empréstimos" },
      { name: "description", content: "Clientes com CPF, telefone, histórico de empréstimos e documentos." },
      { property: "og:title", content: "Clientes — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Cadastro de clientes e seus documentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ClientesPage,
});

function ClientesPage() {
  const { session, carregando } = useProtegido();
  const [aberto, setAberto] = useState<string | null>(null);
  if (carregando || !session) return <Carregando />;

  return (
    <AppShell titulo="Clientes" subtitulo="Cadastro, histórico e documentos">
      <button className="w-full rounded-lg bg-primary py-2.5 text-xs font-medium text-primary-foreground">
        Novo cliente
      </button>
      <div className="space-y-3">
        {clientesExemplo.map((c) => {
          const emps = emprestimosExemplo.filter((e) => e.clienteId === c.id);
          const docs = emps.flatMap((e) => e.documentos);
          const exp = aberto === c.id;
          return (
            <div key={c.id} className="rounded-xl border border-border bg-card">
              <button onClick={() => setAberto(exp ? null : c.id)} className="flex w-full items-center gap-3 p-3 text-left">
                <div className="grid size-10 place-items-center rounded-lg bg-muted text-xs font-bold text-muted-foreground">
                  {c.nome.split(" ").pop()?.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.nome} <span className="text-[10px] text-warning">(exemplo)</span></p>
                  <p className="text-[11px] text-muted-foreground">CPF {c.cpf} · {c.telefone}</p>
                </div>
                <span className="text-[11px] text-muted-foreground">{emps.length} empr.</span>
              </button>
              {exp && (
                <div className="space-y-3 border-t border-border p-3">
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Histórico</p>
                    {emps.map((e) => (
                      <div key={e.id} className="flex items-center justify-between py-1 text-xs">
                        <span>{dataBR(e.data)} · {brl(e.valor)}</span>
                        <StatusBadge status={e.situacao} />
                      </div>
                    ))}
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Documentos</p>
                    {docs.map((d) => (
                      <p key={d} className="flex items-center gap-2 py-1 text-xs text-primary">
                        <FileText className="size-3.5" /> {d}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
