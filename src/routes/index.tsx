import { descontoAntecipacao } from "@/lib/finance";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Copy, FileUp, MessageCircle, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";

import { minhaAreaCliente } from "@/lib/areaCliente.functions";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { CapitalDisponivelCredor } from "@/components/CapitalDisponivel";
import { PedidosEmprestimo } from "@/components/PedidosEmprestimo";
import { PagamentoDialog } from "@/components/PagamentoDialog";
import { RelatorioMes } from "@/components/RelatorioMes";
import { Button } from "@/components/ui/button";
import { useAuth, useProtegido } from "@/hooks/useAuth";
import { Landing } from "@/components/Landing";
import { useClientes, useCobrancas, useEmprestimos, useInvalidarTudo, usePerfilCredor, useSincronizacao } from "@/hooks/useDados";
import { brl, dataBR, hojeISO, mesAtual, nomeMes, resumoJurosMes, somaMeses, statusCobranca, valorComAtraso, type Cobranca } from "@/lib/finance";
import { diasParaLembrete, linkLembrete, mensagemLembrete, telefoneWhatsApp } from "@/lib/lembretes";
import { chavePixValida, gerarPix } from "@/lib/pix";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Juros em Dia — Seus empréstimos organizados" },
      { name: "description", content: "Organize clientes, empréstimos, contratos, cobranças e pagamentos em um só lugar." },
      { property: "og:title", content: "Juros em Dia — Seus empréstimos organizados" },
      { property: "og:description", content: "Clientes, contratos, cobranças e pagamentos de quem empresta dinheiro, em um só lugar." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Inicio,
});

function Inicio() {
  const { session, carregando } = useAuth();
  // Cliente que criou conta/entrou pelo Google a partir do convite volta para a formalização.
  const retorno = typeof window !== "undefined" && session ? sessionStorage.getItem("retorno") : null;
  useEffect(() => {
    if (retorno && /^\/(f|area-cliente)\/[\w-]+$/.test(retorno)) {
      sessionStorage.removeItem("retorno");
      window.location.replace(retorno);
    }
  }, [retorno]);
  // Conta de cliente vinculada vai para a própria área, nunca para o painel do credor.
  const minhaArea = useServerFn(minhaAreaCliente);
  const [area, setArea] = useState<"?" | "nao" | string>("?");
  useEffect(() => {
    if (!session) { setArea("?"); return; }
    minhaArea().then((r) => {
      if (r && !r.tambemCredor) { setArea(r.token); window.location.replace(`/area-cliente/${r.token}`); }
      else setArea("nao");
    }).catch(() => setArea("nao"));
  }, [session, minhaArea]);
  if (carregando || retorno || (session && area !== "nao")) return <Carregando />;
  return session ? <Painel /> : <Landing />;
}

function Painel() {
  const { session, carregando } = useProtegido();
  const [pagando, setPagando] = useState<{ cobranca: Cobranca; nome: string } | null>(null);
  const ativo = !!session;
  useSincronizacao(ativo);
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const perfil = usePerfilCredor(ativo);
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
  const ativos = emps.filter((e) => e.status === "ativo");
  const principalAtivo = ativos.reduce((s, e) => s + e.valor_principal, 0);
  const capitalSocios = ativos.filter((e) => e.socio_id).reduce((s, e) => s + e.valor_principal, 0);
  const capitalMeu = principalAtivo - capitalSocios;
  const jurosMes = resumoJurosMes(cobs, mes);
  const recebidoMes = jurosMes.recebido;
  const previstoMes = cobs.filter((c) => c.mes_referencia === mes).reduce((s, c) => s + c.valor_previsto, 0);
  const atrasadas = cobs.filter((c) => statusCobranca(c) === "atrasado");
  const totalAtraso = atrasadas.reduce((s, c) => s + c.valor_previsto, 0);

  const kpis: { rotulo: string; valor: string; cor?: string; detalhe?: string }[] = [
    { rotulo: "Clientes", valor: String((clientes.data ?? []).length) },
    { rotulo: "Empréstimos", valor: String(emps.length) },
    {
      rotulo: "Capital na rua",
      valor: brl(principalAtivo),
      detalhe: `Seu: ${brl(capitalMeu)} · Sócios: ${brl(capitalSocios)}`,
    },
    { rotulo: "Juros recebidos no mês", valor: brl(recebidoMes), cor: "text-success" },
    { rotulo: "Juros previstos no mês", valor: brl(previstoMes) },
    { rotulo: "Total de juros do mês", valor: brl(jurosMes.total), detalhe: `Recebidos: ${brl(jurosMes.recebido)} · A receber: ${brl(jurosMes.aReceber)}` },
    { rotulo: "Em atraso", valor: brl(totalAtraso), cor: "text-destructive" },
  ];

  // Próximos vencimentos: cobranças não pagas, da mais urgente para a mais distante.
  const proximos = cobs
    .filter((c) => statusCobranca(c) !== "pago")
    .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))
    .slice(0, 6);

  // Lembretes: atrasadas (todo dia até pagar), vencendo hoje ou daqui a dois dias.
  const chavePix =
    perfil.data?.chave_pix && chavePixValida(perfil.data.chave_pix) ? perfil.data.chave_pix : null;
  const totalDe = (c: Cobranca) => {
    const emp = emps.find((e) => e.id === c.emprestimo_id);
    return valorComAtraso(c, emp?.juros_diario ?? 0, undefined, emp?.juros_atraso_cada_dias ?? 1);
  };
  const pixDe = (c: Cobranca, valor = totalDe(c)) => {
    if (!chavePix) return null;
    try {
      return gerarPix({
        chave: chavePix,
        nome: perfil.data?.nome ?? "",
        cidade: perfil.data?.cidade ?? "",
        valor,
        txid: c.id,
      });
    } catch {
      return null;
    }
  };

  const lembretes = cobs.flatMap((c) => {
    if (statusCobranca(c) === "pago") return [];
    const emp = emps.find((e) => e.id === c.emprestimo_id);
    if (!emp) return [];
    const cli = (clientes.data ?? []).find((x) => x.id === emp.cliente_id);
    const dias = diasParaLembrete(c.data_vencimento, undefined, cli?.antecipacao_ativa ? (cli.antecipacao_dias ?? 7) : undefined);
    if (dias === null) return [];
    const desconto = descontoAntecipacao(cli, c);
    const aPagar = Math.max(0, totalDe(c) - (c.valor_pago ?? 0) - desconto);
    const tel = telefoneWhatsApp(cli?.telefone ?? null);
    const pix = pixDe(c, aPagar);
    const msg = mensagemLembrete({
      nome: cli?.nome ?? "",
      dias,
      vencimento: c.data_vencimento,
      juros: Math.max(0, totalDe(c) - (c.valor_pago ?? 0)),
      desconto,
      principal: emp.valor_principal,
      pix,
    });
    return [{ c, dias, desconto, aPagar, nome: cli?.nome ?? "—", link: tel ? linkLembrete(tel, msg) : null, pix }];
  }).sort((a, b) => a.dias - b.dias);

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
            {k.detalhe && <p className="mt-1 text-[11px] text-muted-foreground">{k.detalhe}</p>}
          </div>
        ))}
      </div>

      <Button asChild variant="outline" className="h-auto w-full justify-between gap-3 whitespace-normal py-3">
        <Link to="/previsao">
          <span className="flex items-center gap-2"><TrendingUp className="size-4 text-success" /> Previsão mensal: todos pagando</span>
          <ArrowRight className="size-4" />
        </Link>
      </Button>

      <CapitalDisponivelCredor />
      <PedidosEmprestimo userId={session.user.id} />

      <section>
        <h2 className="text-sm font-semibold">Lembretes de hoje</h2>
        <p className="mb-2 text-[11px] text-muted-foreground">
          Toque em Avisar no celular do seu WhatsApp Business: a mensagem abre pronta com o Pix copia e cola.
        </p>
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {lembretes.length === 0 && (
            <p className="p-4 text-xs text-muted-foreground">Nenhum cliente para lembrar hoje.</p>
          )}
          {lembretes.map((l) => (
            <div key={l.c.id} className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{l.nome}</p>
                <p className="text-[11px] text-muted-foreground">
                  {l.dias < 0 ? (
                    <span className="font-semibold text-destructive">Atrasado há {-l.dias} dia{l.dias < -1 ? "s" : ""}</span>
                  ) : l.dias === 0 ? "Vence hoje" : l.dias === 1 ? "Vence amanhã" : `Vence em ${l.dias} dias (${dataBR(l.c.data_vencimento)})`} · {brl(l.aPagar)}{l.desconto > 0 ? ` com ${brl(l.desconto)} de desconto por antecipação` : ""}
                </p>
              </div>
              {l.link ? (
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <a
                    href={l.link}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 rounded-lg bg-success px-2.5 py-1.5 text-[11px] font-semibold text-success-foreground"
                  >
                    <MessageCircle className="size-3.5" /> Avisar
                  </a>
                  {l.pix && (
                    <button
                      onClick={() =>
                        navigator.clipboard
                          .writeText(l.pix ?? "")
                          .then(() => toast.success("Pix copiado."))
                      }
                      className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[10px] font-semibold"
                    >
                      <Copy className="size-3" /> Copiar Pix
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-destructive">Sem celular válido</span>
              )}
            </div>
          ))}
        </div>
      </section>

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

      <RelatorioMes
        clientes={clientes.data ?? []}
        emprestimos={emps}
        cobrancas={cobs}
      />

      {pagando && (
        <PagamentoDialog
          cliente={(clientes.data ?? []).find((c) => c.id === emps.find((e) => e.id === pagando.cobranca.emprestimo_id)?.cliente_id)}
          cobranca={pagando.cobranca}
          jurosDiario={emps.find((e) => e.id === pagando.cobranca.emprestimo_id)?.juros_diario ?? 0}
          cadaDias={emps.find((e) => e.id === pagando.cobranca.emprestimo_id)?.juros_atraso_cada_dias ?? 1}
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
