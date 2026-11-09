import { createFileRoute, Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { useState } from "react";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { brl, dataBR, emprestimosExemplo, nomeCliente, type SituacaoEmp } from "@/lib/exemplos";

export const Route = createFileRoute("/emprestimos")({
  head: () => ({
    meta: [
      { title: "Empréstimos — Meu Controle de Empréstimos" },
      { name: "description", content: "Lista de empréstimos com valor, vencimento, saldo pendente e situação." },
      { property: "og:title", content: "Empréstimos — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Acompanhe empréstimos pagos, pendentes e vencidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmprestimosPage,
});

const filtros: { id: SituacaoEmp | "todos"; rotulo: string }[] = [
  { id: "todos", rotulo: "Todos" },
  { id: "pendente", rotulo: "Pendentes" },
  { id: "vencido", rotulo: "Vencidos" },
  { id: "pago", rotulo: "Pagos" },
];

function EmprestimosPage() {
  const { session, carregando } = useProtegido();
  const [filtro, setFiltro] = useState<SituacaoEmp | "todos">("todos");
  if (carregando || !session) return <Carregando />;
  const lista = emprestimosExemplo.filter((e) => filtro === "todos" || e.situacao === filtro);

  return (
    <AppShell titulo="Empréstimos" subtitulo="Valores, vencimentos e saldos">
      <Link
        to="/importar"
        className="flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground"
      >
        <FileUp className="size-4" /> Importar promissória (PDF)
      </Link>
      <div className="flex gap-2 overflow-x-auto">
        {filtros.map((f) => (
          <button
            key={f.id}
            onClick={() => setFiltro(f.id)}
            className={`rounded-full border px-3 py-1 text-xs ${filtro === f.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
          >
            {f.rotulo}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {lista.map((e) => (
          <div key={e.id} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium">{nomeCliente(e.clienteId)} <span className="text-[10px] text-warning">(exemplo)</span></p>
                <p className="text-[11px] text-muted-foreground">
                  {dataBR(e.data)} → vence {dataBR(e.vencimento)} · {e.taxa}% informado
                </p>
              </div>
              <StatusBadge status={e.situacao} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
              <div><p className="text-muted-foreground">Valor</p><p className="font-semibold">{brl(e.valor)}</p></div>
              <div><p className="text-muted-foreground">Recebido</p><p className="font-semibold text-success">{brl(e.recebido)}</p></div>
              <div><p className="text-muted-foreground">Saldo</p><p className={`font-semibold ${e.situacao === "vencido" ? "text-destructive" : ""}`}>{brl(e.valor - e.recebido)}</p></div>
            </div>
            {e.situacao !== "pago" && (
              <button className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-medium">
                Registrar pagamento
              </button>
            )}
          </div>
        ))}
      </div>
    </AppShell>
  );
}
