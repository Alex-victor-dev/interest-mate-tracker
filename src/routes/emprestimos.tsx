import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell, StatusBadge } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { PagamentoDialog } from "@/components/PagamentoDialog";
import { useClientes, useCobrancas, useEmprestimos, useInvalidarTudo } from "@/hooks/useDados";
import { useProtegido } from "@/hooks/useAuth";
import { criarEmprestimo, excluirEmprestimo, quitarEmprestimo } from "@/lib/db";
import {
  brl,
  dataBR,
  hojeISO,
  jurosMensal,
  nomeMes,
  statusCobranca,
  type Cobranca,
  type Emprestimo,
} from "@/lib/finance";

type Busca = { novo?: string };

export const Route = createFileRoute("/emprestimos")({
  validateSearch: (search: Record<string, unknown>): Busca => ({
    novo: search["novo"] === "1" ? "1" : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Empréstimos Ativos e Quitados — CrediFlux" },
      {
        name: "description",
        content:
          "Cadastre empréstimos com juros mensais, registre pagamentos de juros e faça a quitação do principal.",
      },
      { property: "og:title", content: "Empréstimos Ativos e Quitados — CrediFlux" },
      {
        property: "og:description",
        content: "Lista filtrável de empréstimos com juros mensais, atrasos e quitação.",
      },
    ],
  }),
  component: EmprestimosPage,
});

type Filtro = "ativo" | "atraso" | "quitado";

function EmprestimosPage() {
  const { session, carregando } = useProtegido();
  const ativo = !!session;
  const busca = Route.useSearch();
  const navigate = Route.useNavigate();
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const invalidar = useInvalidarTudo();

  const [filtro, setFiltro] = useState<Filtro>("ativo");
  const [novoAberto, setNovoAberto] = useState(false);
  const [pagamento, setPagamento] = useState<Cobranca | null>(null);
  const [quitando, setQuitando] = useState<Emprestimo | null>(null);
  const [detalhe, setDetalhe] = useState<string | null>(null);

  useEffect(() => {
    if (busca.novo === "1") {
      setNovoAberto(true);
      navigate({ to: ".", search: { novo: undefined }, replace: true });
    }
  }, [busca.novo, navigate]);

  const hoje = hojeISO();

  const lista = useMemo(() => {
    const cob = cobrancas.data ?? [];
    return (emprestimos.data ?? [])
      .map((e) => {
        const minhas = cob.filter((c) => c.emprestimo_id === e.id);
        const emAberto = minhas.filter((c) => statusCobranca(c, hoje) !== "pago");
        const atrasadas = emAberto.filter((c) => statusCobranca(c, hoje) === "atrasado");
        const proxima = emAberto.sort((a, b) =>
          a.data_vencimento.localeCompare(b.data_vencimento),
        )[0];
        return {
          emprestimo: e,
          nome: (clientes.data ?? []).find((c) => c.id === e.cliente_id)?.nome ?? "Cliente",
          cobrancas: minhas.sort((a, b) => b.mes_referencia.localeCompare(a.mes_referencia)),
          atrasadas: atrasadas.length,
          proxima,
          jurosRecebidos: minhas.reduce((s, c) => s + (c.valor_pago ?? 0), 0),
        };
      })
      .filter((l) =>
        filtro === "quitado"
          ? l.emprestimo.status === "quitado"
          : filtro === "atraso"
            ? l.emprestimo.status === "ativo" && l.atrasadas > 0
            : l.emprestimo.status === "ativo",
      );
  }, [emprestimos.data, cobrancas.data, clientes.data, filtro, hoje]);

  const remover = async (e: Emprestimo) => {
    if (!confirm("Excluir este empréstimo e todas as suas cobranças?")) return;
    try {
      await excluirEmprestimo(e.id);
      invalidar();
      toast.success("Empréstimo excluído");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Erro ao excluir");
    }
  };

  if (carregando || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-xs text-muted-foreground">Carregando…</p>
      </div>
    );
  }

  return (
    <AppShell titulo="Empréstimos" subtitulo="Juros mensais, prazo indeterminado">
      <button
        onClick={() => setNovoAberto(true)}
        className="w-full rounded-lg bg-secondary py-2.5 text-xs font-medium text-secondary-foreground"
      >
        Novo empréstimo
      </button>

      <div className="flex gap-2">
        {(
          [
            ["ativo", "Ativos"],
            ["atraso", "Em atraso"],
            ["quitado", "Quitados"],
          ] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            onClick={() => setFiltro(valor)}
            className={`rounded-full px-3 py-1 text-[10px] font-medium uppercase tracking-wide ${
              filtro === valor
                ? "bg-secondary text-secondary-foreground"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
          Nenhum empréstimo nesta lista.
        </div>
      ) : (
        <div className="space-y-3">
          {lista.map(({ emprestimo, nome, cobrancas: minhas, atrasadas, proxima, jurosRecebidos }) => (
            <div
              key={emprestimo.id}
              className={`rounded-xl border border-border bg-card p-4 shadow-sm border-l-4 ${
                emprestimo.status === "quitado"
                  ? "border-l-success"
                  : atrasadas > 0
                    ? "border-l-destructive"
                    : "border-l-warning"
              }`}
            >
              <div className="flex justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">{nome}</h3>
                  <p className="text-xs text-muted-foreground">
                    {brl(emprestimo.valor_principal)} · {emprestimo.taxa_juros_mensal}% ao mês ·
                    vence dia {emprestimo.dia_vencimento}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Desde {dataBR(emprestimo.data_emprestimo)}
                    {emprestimo.data_quitacao && ` · quitado em ${dataBR(emprestimo.data_quitacao)}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold">{brl(jurosMensal(emprestimo))}</p>
                  <p className="text-[9px] uppercase tracking-tighter text-muted-foreground">
                    juros/mês
                  </p>
                  {emprestimo.status === "quitado" ? (
                    <StatusBadge status="pago" />
                  ) : (
                    <StatusBadge status={atrasadas > 0 ? "atrasado" : "pendente"} />
                  )}
                </div>
              </div>

              <p className="mt-2 text-[10px] text-muted-foreground">
                Juros recebidos: <span className="font-semibold text-success">{brl(jurosRecebidos)}</span>
                {proxima && ` · próxima cobrança ${dataBR(proxima.data_vencimento)}`}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {proxima && (
                  <button
                    onClick={() => setPagamento(proxima)}
                    className="flex-1 rounded-lg border border-border py-2 text-xs font-medium"
                  >
                    Registrar juros
                  </button>
                )}
                {emprestimo.status === "ativo" && (
                  <button
                    onClick={() => setQuitando(emprestimo)}
                    className="flex-1 rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground"
                  >
                    Quitar
                  </button>
                )}
                <button
                  onClick={() => setDetalhe(detalhe === emprestimo.id ? null : emprestimo.id)}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-medium"
                >
                  {detalhe === emprestimo.id ? "Ocultar" : "Extrato"}
                </button>
                <button
                  onClick={() => remover(emprestimo)}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-destructive"
                >
                  Excluir
                </button>
              </div>

              {detalhe === emprestimo.id && (
                <div className="mt-3 divide-y divide-border border-t border-border">
                  {minhas.length === 0 && (
                    <p className="pt-3 text-[11px] text-muted-foreground">
                      Nenhuma cobrança gerada ainda.
                    </p>
                  )}
                  {minhas.map((c) => (
                    <div key={c.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="text-xs font-medium">{nomeMes(c.mes_referencia)}</p>
                        <p className="text-[10px] text-muted-foreground">
                          Vence {dataBR(c.data_vencimento)}
                          {c.data_pagamento && ` · pago em ${dataBR(c.data_pagamento)}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium">
                          {brl(c.valor_pago ?? c.valor_previsto)}
                        </span>
                        <StatusBadge status={statusCobranca(c, hoje)} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {novoAberto && (
        <NovoEmprestimo
          onFechar={() => setNovoAberto(false)}
          onSalvo={() => {
            invalidar();
            setNovoAberto(false);
          }}
        />
      )}

      <PagamentoDialog
        cobranca={pagamento}
        onFechar={() => setPagamento(null)}
        onSucesso={() => toast.success("Pagamento de juros registrado")}
      />

      {quitando && (
        <QuitacaoDialog
          emprestimo={quitando}
          onFechar={() => setQuitando(null)}
          onSalvo={() => {
            invalidar();
            setQuitando(null);
          }}
        />
      )}
    </AppShell>
  );
}

function NovoEmprestimo({ onFechar, onSalvo }: { onFechar: () => void; onSalvo: () => void }) {
  const clientes = useClientes();
  const [clienteId, setClienteId] = useState("");
  const [principal, setPrincipal] = useState("");
  const [taxa, setTaxa] = useState("");
  const [data, setData] = useState(hojeISO());
  const [dia, setDia] = useState("5");
  const [observacoes, setObservacoes] = useState("");
  const [salvando, setSalvando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      await criarEmprestimo({
        cliente_id: clienteId,
        valor_principal: Number(principal),
        taxa_juros_mensal: Number(taxa),
        data_emprestimo: data,
        dia_vencimento: Number(dia),
        observacoes,
      });
      toast.success("Empréstimo cadastrado");
      onSalvo();
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Erro ao salvar");
    } finally {
      setSalvando(false);
    }
  };

  const previa =
    Number(principal) > 0 && Number(taxa) > 0
      ? brl((Number(principal) * Number(taxa)) / 100)
      : null;

  return (
    <Modal titulo="Novo empréstimo" onFechar={onFechar}>
      <form onSubmit={enviar} className="space-y-3">
        <Campo rotulo="Cliente">
          <select
            required
            value={clienteId}
            onChange={(e) => setClienteId(e.target.value)}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
          >
            <option value="">Selecione…</option>
            {(clientes.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Principal (R$)">
            <input
              required
              type="number"
              step="0.01"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </Campo>
          <Campo rotulo="Juros ao mês (%)">
            <input
              required
              type="number"
              step="0.01"
              value={taxa}
              onChange={(e) => setTaxa(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </Campo>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Data do empréstimo">
            <input
              required
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </Campo>
          <Campo rotulo="Dia do vencimento">
            <input
              required
              type="number"
              min={1}
              max={31}
              value={dia}
              onChange={(e) => setDia(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
            />
          </Campo>
        </div>
        <Campo rotulo="Observações">
          <textarea
            rows={2}
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </Campo>
        {previa && (
          <p className="text-[11px] text-muted-foreground">
            Juros mensal: <span className="font-semibold text-foreground">{previa}</span> — cobrado
            todo mês enquanto o empréstimo estiver ativo.
          </p>
        )}
        <button
          type="submit"
          disabled={salvando}
          className="w-full rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground disabled:opacity-60"
        >
          Cadastrar
        </button>
      </form>
    </Modal>
  );
}

function QuitacaoDialog({
  emprestimo,
  onFechar,
  onSalvo,
}: {
  emprestimo: Emprestimo;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [data, setData] = useState(hojeISO());
  const [valor, setValor] = useState(String(emprestimo.valor_principal));
  const [salvando, setSalvando] = useState(false);

  const confirmar = async () => {
    setSalvando(true);
    try {
      await quitarEmprestimo({
        emprestimo,
        data_quitacao: data,
        valor_principal_pago: Number(valor),
      });
      toast.success("Empréstimo quitado");
      onSalvo();
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Erro ao quitar");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Quitar empréstimo" onFechar={onFechar}>
      <p className="text-xs text-muted-foreground">
        A quitação encerra o contrato, baixa o principal e marca o juros do mês como pago pelo valor
        cheio de {brl(jurosMensal(emprestimo))} (sem cálculo proporcional). Nenhuma cobrança futura
        será gerada.
      </p>
      <Campo rotulo="Data da quitação">
        <input
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </Campo>
      <Campo rotulo="Principal pago (R$)">
        <input
          type="number"
          step="0.01"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </Campo>
      <button
        onClick={confirmar}
        disabled={salvando}
        className="w-full rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground disabled:opacity-60"
      >
        Confirmar quitação
      </button>
    </Modal>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {rotulo}
      </span>
      {children}
    </label>
  );
}
