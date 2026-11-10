import { createFileRoute, Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { PagamentoDialog } from "@/components/PagamentoDialog";
import { useProtegido } from "@/hooks/useAuth";
import { useClientes, useCobrancas, useEmprestimos, useInvalidarTudo, useSincronizacao } from "@/hooks/useDados";
import { quitarEmprestimo } from "@/lib/db";
import { brl, dataBR, hojeISO, jurosMensal, statusCobranca, type Cobranca, type Emprestimo } from "@/lib/finance";

export const Route = createFileRoute("/emprestimos")({
  head: () => ({
    meta: [
      { title: "Empréstimos — Meu Controle de Empréstimos" },
      { name: "description", content: "Lista de empréstimos com valor, juros mensais, cobranças e situação." },
      { property: "og:title", content: "Empréstimos — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Acompanhe empréstimos ativos, quitados e em atraso." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmprestimosPage,
});

type Filtro = "todos" | "ativo" | "quitado" | "atrasado";

const filtros: { id: Filtro; rotulo: string }[] = [
  { id: "todos", rotulo: "Todos" },
  { id: "ativo", rotulo: "Ativos" },
  { id: "atrasado", rotulo: "Em atraso" },
  { id: "quitado", rotulo: "Quitados" },
];

function EmprestimosPage() {
  const { session, carregando } = useProtegido();
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [pagando, setPagando] = useState<{ cobranca: Cobranca; nome: string } | null>(null);
  const [quitando, setQuitando] = useState<Emprestimo | null>(null);
  const ativo = !!session;
  useSincronizacao(ativo);
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const invalidar = useInvalidarTudo();

  if (carregando || !session) return <Carregando />;
  if (clientes.isLoading || emprestimos.isLoading || cobrancas.isLoading) return <Carregando />;

  const nomeDe = (id: string) => (clientes.data ?? []).find((c) => c.id === id)?.nome ?? "—";
  const cobrancasDe = (id: string) => (cobrancas.data ?? []).filter((c) => c.emprestimo_id === id);
  const temAtraso = (id: string) => cobrancasDe(id).some((c) => statusCobranca(c) === "atrasado");

  const lista = (emprestimos.data ?? []).filter((e) => {
    if (filtro === "todos") return true;
    if (filtro === "atrasado") return e.status === "ativo" && temAtraso(e.id);
    return e.status === filtro;
  });

  return (
    <AppShell titulo="Empréstimos" subtitulo="Valores, juros mensais e cobranças">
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
      {lista.length === 0 && (
        <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">
          Nenhum empréstimo neste filtro.
        </p>
      )}
      <div className="space-y-3">
        {lista.map((e) => {
          const cobs = cobrancasDe(e.id);
          const recebido = cobs.reduce((s, c) => s + (c.valor_pago ?? 0), 0);
          const proxima = cobs
            .filter((c) => statusCobranca(c) !== "pago")
            .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))[0];
          return (
            <div key={e.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-medium">{nomeDe(e.cliente_id)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {dataBR(e.data_emprestimo)} · {e.taxa_juros_mensal}% ao mês · vence dia {e.dia_vencimento}
                  </p>
                </div>
                {e.status === "quitado" ? (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                    Quitado
                  </span>
                ) : temAtraso(e.id) ? (
                  <StatusBadge status="atrasado" />
                ) : (
                  <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold uppercase text-success">
                    Ativo
                  </span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><p className="text-muted-foreground">Principal</p><p className="font-semibold">{brl(e.valor_principal)}</p></div>
                <div><p className="text-muted-foreground">Juros/mês</p><p className="font-semibold">{brl(jurosMensal(e))}</p></div>
                <div><p className="text-muted-foreground">Juros recebidos</p><p className="font-semibold text-success">{brl(recebido)}</p></div>
              </div>
              {e.status === "ativo" && proxima && (
                <div className="mt-3 flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-xs">
                  <span>
                    Juros de {dataBR(proxima.data_vencimento)}: <b>{brl(proxima.valor_previsto)}</b>{" "}
                    <StatusBadge status={statusCobranca(proxima)} />
                  </span>
                  <button
                    onClick={() => setPagando({ cobranca: proxima, nome: nomeDe(e.cliente_id) })}
                    className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground"
                  >
                    Registrar pagamento
                  </button>
                </div>
              )}
              {e.status === "ativo" && (
                <button
                  onClick={() => setQuitando(e)}
                  className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-medium"
                >
                  Quitar empréstimo (receber o principal)
                </button>
              )}
            </div>
          );
        })}
      </div>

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
      {quitando && (
        <QuitacaoDialog
          emprestimo={quitando}
          nomeCliente={nomeDe(quitando.cliente_id)}
          onFechar={() => setQuitando(null)}
          onSalvo={() => {
            setQuitando(null);
            invalidar();
          }}
        />
      )}
    </AppShell>
  );
}

function QuitacaoDialog({
  emprestimo,
  nomeCliente,
  onFechar,
  onSalvo,
}: {
  emprestimo: Emprestimo;
  nomeCliente: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [valor, setValor] = useState(String(emprestimo.valor_principal).replace(".", ","));
  const [data, setData] = useState(hojeISO());
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const numero = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!(numero > 0)) {
      toast.error("Informe um valor válido.");
      return;
    }
    setSalvando(true);
    try {
      await quitarEmprestimo({ emprestimo, data_quitacao: data, valor_principal_pago: numero });
      toast.success("Empréstimo quitado");
      onSalvo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao quitar");
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={`Quitar empréstimo — ${nomeCliente}`} onFechar={onFechar}>
      <p className="text-xs text-muted-foreground">
        O juros do mês da quitação é cobrado <b>por inteiro</b> ({brl(jurosMensal(emprestimo))}), sem pró-rata, e
        nenhuma cobrança futura será gerada.
      </p>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Principal recebido (R$)</span>
        <input
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          inputMode="decimal"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Data da quitação</span>
        <input
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <button
        disabled={salvando}
        onClick={salvar}
        className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        {salvando ? "Salvando…" : "Confirmar quitação"}
      </button>
    </Modal>
  );
}
