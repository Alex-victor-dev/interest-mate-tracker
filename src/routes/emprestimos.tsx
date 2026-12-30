import { createFileRoute, Link } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { PagamentoDialog } from "@/components/PagamentoDialog";
import { useProtegido } from "@/hooks/useAuth";
import { useAmortizacoes, useClientes, useCobrancas, useEmprestimos, useInvalidarTudo, useSincronizacao } from "@/hooks/useDados";
import { editarDatasEmprestimo, atualizarJurosDiario, definirAmortizacao, definirModoAmortizacao, definirMinimoAmortizacao, definirSocioEmprestimo, listarHistoricoAmortizacao, listarSocios, quitarEmprestimo, desfazerPagamento, type Socio } from "@/lib/db";
import { useMutation, useQuery } from "@tanstack/react-query";
import { jurosDoPeriodo, rotuloBaseJuros, saldoDevedor, type Amortizacao } from "@/lib/baseJuros";
import { blocosDeAtraso, brl, dataBR, divisaoJuros, diasDeAtraso, hojeISO, mesAtual, mesRef, somaMeses, textoAtraso, valorComAtraso, statusCobranca, minutosParaDesfazer, primeiroMes, vencimentoDoMes, type Cobranca, type Emprestimo } from "@/lib/finance";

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
  const [diario, setDiario] = useState<Emprestimo | null>(null);
  const [editandoDatas, setEditandoDatas] = useState<Emprestimo | null>(null);
  const [capital, setCapital] = useState<Emprestimo | null>(null);
  const ativo = !!session;
  useSincronizacao(ativo);
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const amortizacoes = useAmortizacoes(ativo);
  const amort = amortizacoes.data ?? [];
  const invalidar = useInvalidarTudo();
  const socios = useQuery({ queryKey: ["socios"], queryFn: listarSocios, enabled: ativo });
  const historicoAmort = useQuery({ queryKey: ["historico-amortizacao"], queryFn: listarHistoricoAmortizacao, enabled: ativo });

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
          const desfazivel = cobs.find((c) => c.data_pagamento && minutosParaDesfazer(c.pago_registrado_em) > 0);
          return (
            <div key={e.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-sm font-medium">{nomeDe(e.cliente_id)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {dataBR(e.data_emprestimo)} · {e.taxa_juros_mensal}% ao mês · vence dia {e.dia_vencimento}
                  </p>
                </div>
                {e.status === "renegociado" ? (
                  <Link to="/acordos" className="text-xs font-semibold text-primary">Renegociado · ver acordo</Link>
                ) : e.status === "quitado" ? (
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
                <div><p className="text-muted-foreground">Juros/mês</p><p className="font-semibold">{brl(jurosDoPeriodo(e, amort, somaMeses(mesAtual(), 1)))}</p></div>
                <div><p className="text-muted-foreground">Juros recebidos</p><p className="font-semibold text-success">{brl(recebido)}</p></div>
              </div>
              {e.status === "ativo" && (
                <button onClick={() => setEditandoDatas(e)} className="mt-3 w-full rounded-lg border border-border px-3 py-2 text-xs font-semibold">
                  Editar data e vencimento
                </button>
              )}
              {e.status === "ativo" && proxima && (
                <div className="mt-3 flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-xs">
                  <span>
                    Juros de {dataBR(proxima.data_vencimento)}: <b>{brl(valorComAtraso(proxima, e.juros_diario, undefined, e.juros_atraso_cada_dias ?? 1))}</b>{" "}
                    {(e.juros_diario ?? 0) > 0 && blocosDeAtraso(diasDeAtraso(proxima), e.juros_atraso_cada_dias ?? 1) > 0 && (
                      <span className="text-destructive">
                        ({brl(proxima.valor_previsto)} + {(e.juros_atraso_cada_dias ?? 1) > 1 ? `${blocosDeAtraso(diasDeAtraso(proxima), e.juros_atraso_cada_dias ?? 1)}× ${brl(e.juros_diario ?? 0)}` : `${diasDeAtraso(proxima)}d × ${brl(e.juros_diario ?? 0)}`}){" "}
                      </span>
                    )}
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
              {desfazivel && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs">
                  <span className="min-w-0 text-muted-foreground">
                    Pago {brl(desfazivel.valor_pago ?? 0)}{(desfazivel.desconto_antecipacao ?? 0) > 0 ? ` · desconto ${brl(desfazivel.desconto_antecipacao ?? 0)}` : ""} ({dataBR(desfazivel.data_vencimento)}) · desfazer disponível por {minutosParaDesfazer(desfazivel.pago_registrado_em)} min
                  </span>
                  <button
                    className="shrink-0 rounded-lg border border-destructive px-3 py-1.5 text-[11px] font-semibold text-destructive"
                    onClick={async () => {
                      if (!confirm("Desfazer este pagamento? A cobrança volta a ficar em aberto.")) return;
                      try {
                        await desfazerPagamento(desfazivel.id, desfazivel.data_vencimento);
                        invalidar();
                        toast.success("Pagamento desfeito. A cobrança voltou a ficar em aberto.");
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Não foi possível desfazer.");
                      }
                    }}
                  >
                    Desfazer pagamento
                  </button>
                </div>
              )}
              <div className="mt-3 rounded-lg border border-border px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Base dos juros (contrato)</span>
                  <span className="font-medium">{e.base_juros ? rotuloBaseJuros[e.base_juros] : "Não definida · valor original"}</span>
                </div>
                {e.status === "ativo" && (
                  <label className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Permitir amortização</span>
                    <input
                      type="checkbox"
                      checked={!!e.amortizacao_habilitada}
                      onChange={async (ev) => {
                        const ligar = ev.target.checked;
                        try {
                          await definirAmortizacao(e.id, ligar);
                          invalidar();
                          toast.success(ligar ? "Amortização liberada. O cliente já vê no mesmo link." : "Amortização suspensa. Nada já pago foi alterado.");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Não foi possível alterar.");
                        }
                      }}
                    />
                  </label>
                )}
                {e.status === "ativo" && e.amortizacao_habilitada && (
                  <label className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Quando o cliente pode amortizar</span>
                    <select
                      value={e.amortizacao_modo ?? "junto_juros"}
                      className="rounded-md border border-border bg-background px-2 py-1"
                      onChange={async (ev) => {
                        const modo = ev.target.value as "junto_juros" | "independente";
                        try {
                          await definirModoAmortizacao(e.id, modo);
                          invalidar();
                          toast.success(modo === "independente" ? "Cliente pode enviar amortização a qualquer momento." : "Amortização só junto com os juros.");
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Não foi possível alterar.");
                        }
                      }}
                    >
                      <option value="junto_juros">Junto com os juros</option>
                      <option value="independente" disabled={!e.base_juros}>A qualquer momento (independente)</option>
                    </select>
                  </label>
                )}
                {e.status === "ativo" && e.amortizacao_habilitada && (
                  <MinimoAmortizacao e={e} onSalvo={invalidar} />
                )}
                {(() => {
                  const ult = (historicoAmort.data ?? []).find((h) => h.emprestimo_id === e.id);
                  return ult ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Última alteração: {new Date(ult.created_at).toLocaleString("pt-BR")} · {ult.anterior ? "liberada" : "suspensa"} → {ult.novo ? "liberada" : "suspensa"}
                    </p>
                  ) : null;
                })()}
              </div>
              <button
                onClick={() => setCapital(e)}
                className="mt-3 flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
              >
                <span className="text-muted-foreground">De quem é o dinheiro</span>
                <span className="text-right font-medium">
                  {e.socio_id
                    ? `${(socios.data ?? []).find((s) => s.id === e.socio_id)?.nome ?? "Sócio"} · ele ${brl(divisaoJuros(e, amort, somaMeses(mesAtual(), 1)).socio)} / você ${brl(divisaoJuros(e, amort, somaMeses(mesAtual(), 1)).credor)}`
                    : "Meu"}{" "}
                  · <u>Alterar</u>
                </span>
              </button>
              {e.status === "ativo" && (
                <button
                  onClick={() => setDiario(e)}
                  className="mt-3 flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                >
                  <span className="text-muted-foreground">Juros diário por atraso</span>
                  <span className="font-medium">
                    {textoAtraso(e.juros_diario, e.juros_atraso_cada_dias)} · <u>Alterar</u>
                  </span>
                </button>
              )}
              {e.status === "ativo" && (
                <Link to="/acordos" search={{ emprestimo: e.id }} className="mt-3 block w-full rounded-lg bg-primary/10 py-3 text-center text-xs font-semibold text-primary">
                  Simular acordo / parcelar dívida
                </Link>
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

      {editandoDatas && (
        <DatasDialog emprestimo={editandoDatas} nomeCliente={nomeDe(editandoDatas.cliente_id)} onFechar={() => setEditandoDatas(null)} onSalvo={() => { setEditandoDatas(null); invalidar(); }} />
      )}
      {pagando && (
        <PagamentoDialog
          cliente={(clientes.data ?? []).find((c) => c.id === (emprestimos.data ?? []).find((e) => e.id === pagando.cobranca.emprestimo_id)?.cliente_id)}
          cobranca={pagando.cobranca}
          jurosDiario={(emprestimos.data ?? []).find((x) => x.id === pagando.cobranca.emprestimo_id)?.juros_diario ?? 0}
          cadaDias={(emprestimos.data ?? []).find((x) => x.id === pagando.cobranca.emprestimo_id)?.juros_atraso_cada_dias ?? 1}
          nomeCliente={pagando.nome}
          onFechar={() => setPagando(null)}
          onSalvo={() => {
            setPagando(null);
            invalidar();
          }}
        />
      )}
      {diario && (
        <JurosDiarioDialog
          emprestimo={diario}
          nomeCliente={nomeDe(diario.cliente_id)}
          onFechar={() => setDiario(null)}
          onSalvo={() => {
            setDiario(null);
            invalidar();
          }}
        />
      )}
      {capital && (
        <CapitalDialog
          emprestimo={capital}
          socios={socios.data ?? []}
          nomeCliente={nomeDe(capital.cliente_id)}
          onFechar={() => setCapital(null)}
          onSalvo={() => {
            setCapital(null);
            invalidar();
          }}
        />
      )}
      {quitando && (
        <QuitacaoDialog
          emprestimo={quitando}
          amortizacoes={amort}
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

function DatasDialog({ emprestimo, nomeCliente, onFechar, onSalvo }: { emprestimo: Emprestimo; nomeCliente: string; onFechar: () => void; onSalvo: () => void }) {
  const [data, setData] = useState(emprestimo.data_emprestimo);
  const [dia, setDia] = useState(String(emprestimo.dia_vencimento));
  const numero = Number(dia);
  const valido = /^\d{4}-\d{2}-\d{2}$/.test(data) && data >= "1900-01-01" && data <= hojeISO() && Number.isInteger(numero) && numero >= 1 && numero <= 31;
  const salvar = useMutation({
    mutationFn: () => editarDatasEmprestimo(emprestimo.id, data, numero),
    onSuccess: () => { toast.success("Datas atualizadas. Cobranças em aberto reorganizadas."); onSalvo(); },
    onError: (erro) => toast.error(erro instanceof Error ? erro.message : "Não foi possível editar as datas."),
  });
  return (
    <Modal titulo={`Editar datas — ${nomeCliente}`} onFechar={onFechar}>
      <p className="text-xs text-muted-foreground">A primeira cobrança vence no mês seguinte, no dia escolhido. Os valores e os documentos assinados não mudam. Edição bloqueada se houver pagamento, comprovante ou acordo.</p>
      <label className="block"><span className="mb-1 block text-xs">Data do empréstimo</span><input type="date" min="1900-01-01" max={hojeISO()} value={data} onChange={(ev) => setData(ev.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></label>
      <label className="block"><span className="mb-1 block text-xs">Dia mensal de vencimento</span><input type="number" min="1" max="31" value={dia} onChange={(ev) => setDia(ev.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></label>
      {valido && <p className="rounded-lg bg-muted p-3 text-xs">Primeiro vencimento dos juros: <b>{dataBR(vencimentoDoMes(primeiroMes({ data_emprestimo: data, dia_vencimento: numero }), numero))}</b></p>}
      <button disabled={!valido || salvar.isPending} onClick={() => salvar.mutate()} className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">{salvar.isPending ? "Salvando…" : "Salvar datas"}</button>
    </Modal>
  );
}

function QuitacaoDialog({
  emprestimo,
  amortizacoes,
  nomeCliente,
  onFechar,
  onSalvo,
}: {
  emprestimo: Emprestimo;
  amortizacoes: Amortizacao[];
  nomeCliente: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [valor, setValor] = useState(String(saldoDevedor(emprestimo, amortizacoes)).replace(".", ","));
  const [data, setData] = useState(hojeISO());
  const jurosQuitacao = jurosDoPeriodo(emprestimo, amortizacoes, mesRef(data));
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const numero = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!(numero > 0)) {
      toast.error("Informe um valor válido.");
      return;
    }
    setSalvando(true);
    try {
      await quitarEmprestimo({ emprestimo, data_quitacao: data, valor_principal_pago: numero, amortizacoes });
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
        O juros do mês da quitação é cobrado <b>por inteiro</b> ({brl(jurosQuitacao)}), sem pró-rata, e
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

function JurosDiarioDialog({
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
  const [valor, setValor] = useState(String(emprestimo.juros_diario ?? 0).replace(".", ","));
  const [cadaDias, setCadaDias] = useState(String(emprestimo.juros_atraso_cada_dias ?? 1));
  const [salvando, setSalvando] = useState(false);

  const salvar = async () => {
    const numero = Number((valor || "0").replace(/\./g, "").replace(",", "."));
    const dias = Math.floor(Number(cadaDias));
    if (!(numero >= 0) || numero > 100000) {
      toast.error("Informe um valor válido (0 para não cobrar).");
      return;
    }
    if (!(dias >= 1) || dias > 365) {
      toast.error("Informe um período entre 1 e 365 dias.");
      return;
    }
    setSalvando(true);
    try {
      await atualizarJurosDiario(emprestimo.id, Math.round(numero * 100) / 100, dias);
      toast.success("Regra de atraso salva");
      onSalvo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={`Acréscimo por atraso — ${nomeCliente}`} onFechar={onFechar}>
      <p className="text-xs text-muted-foreground">
        Valor somado junto com o juros do mês a cada período de atraso. Ex.: R$ 50,00 a cada 2 dias ou R$ 20,00 a cada 1 dia. Use 0 para não cobrar.
      </p>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Valor do acréscimo (R$)</span>
        <input
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          inputMode="decimal"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">A cada quantos dias de atraso</span>
        <input
          value={cadaDias}
          onChange={(e) => setCadaDias(e.target.value)}
          inputMode="numeric"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <button
        disabled={salvando}
        onClick={salvar}
        className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        {salvando ? "Salvando…" : "Salvar"}
      </button>
    </Modal>
  );
}

function CapitalDialog({
  emprestimo,
  socios,
  nomeCliente,
  onFechar,
  onSalvo,
}: {
  emprestimo: Emprestimo;
  socios: Socio[];
  nomeCliente: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [socio, setSocio] = useState(emprestimo.socio_id ?? "");
  const [taxa, setTaxa] = useState(String(emprestimo.taxa_socio ?? "").replace(".", ","));
  const [salvando, setSalvando] = useState(false);
  const numero = Number((taxa || "0").replace(",", "."));
  const previa = divisaoJuros({ ...emprestimo, socio_id: socio || null, taxa_socio: numero });

  const salvar = async () => {
    if (socio && !(numero > 0 && numero <= emprestimo.taxa_juros_mensal)) {
      toast.error(`A parte do sócio deve ser entre 0 e ${emprestimo.taxa_juros_mensal}%.`);
      return;
    }
    setSalvando(true);
    try {
      await definirSocioEmprestimo(emprestimo.id, socio || null, socio ? numero : null);
      toast.success("Salvo");
      onSalvo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={`De quem é o dinheiro — ${nomeCliente}`} onFechar={onFechar}>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Capital</span>
        <select value={socio} onChange={(e) => setSocio(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
          <option value="">Meu dinheiro</option>
          {socios.map((s) => (
            <option key={s.id} value={s.id}>{s.nome}</option>
          ))}
        </select>
      </label>
      {socios.length === 0 && <p className="text-[11px] text-muted-foreground">Cadastre sócios na tela Sócios.</p>}
      {socio && (
        <label className="block">
          <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">
            Parte do sócio (% ao mês, de {emprestimo.taxa_juros_mensal}%)
          </span>
          <input value={taxa} onChange={(e) => setTaxa(e.target.value)} inputMode="decimal" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
        </label>
      )}
      <p className="rounded-lg bg-muted px-3 py-2 text-xs">
        Juros do mês {brl(previa.total)}: sócio <b>{brl(previa.socio)}</b> · você <b className="text-success">{brl(previa.credor)}</b>
      </p>
      <button disabled={salvando} onClick={salvar} className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">
        {salvando ? "Salvando…" : "Salvar"}
      </button>
    </Modal>
  );
}

function MinimoAmortizacao({ e, onSalvo }: { e: { id: string; amortizacao_minimo_tipo?: string | null; amortizacao_minimo?: number | null }; onSalvo: () => void }) {
  const [tipo, setTipo] = useState(e.amortizacao_minimo_tipo ?? "");
  const [valor, setValor] = useState(e.amortizacao_minimo != null ? String(e.amortizacao_minimo).replace(".", ",") : "");
  const salvar = async () => {
    const v = Number(valor.replace(",", "."));
    if (tipo && !(v > 0)) { toast.error("Informe um valor maior que zero."); return; }
    try {
      await definirMinimoAmortizacao(e.id, (tipo || null) as "percentual_juros" | "valor" | null, tipo ? v : null);
      onSalvo();
      toast.success("Mínimo de amortização salvo. O cliente já vê no mesmo link.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar.");
    }
  };
  return (
    <div className="mt-2 space-y-1">
      <span className="text-muted-foreground">Mínimo para amortizar</span>
      <div className="flex gap-2">
        <select className="flex-1 rounded-lg border border-border bg-background px-2 py-1.5" value={tipo} onChange={(ev) => setTipo(ev.target.value)}>
          <option value="">Padrão (2× os juros)</option>
          <option value="percentual_juros">% dos juros do período</option>
          <option value="valor">Valor fixo (R$)</option>
        </select>
        {tipo && (
          <input className="w-24 rounded-lg border border-border bg-background px-2 py-1.5" inputMode="decimal" placeholder={tipo === "valor" ? "R$" : "%"} value={valor} onChange={(ev) => setValor(ev.target.value)} />
        )}
        <button onClick={salvar} className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground">Salvar</button>
      </div>
    </div>
  );
}
