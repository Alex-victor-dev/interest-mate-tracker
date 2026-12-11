import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { useAmortizacoes, useClientes, useCobrancas, useEmprestimos, useInvalidarTudo, useSincronizacao } from "@/hooks/useDados";
import { baseDaEscolha, opcoesBaseContrato, textoBaseJuros, type EscolhaBase } from "@/lib/baseJuros";
import { listarSocios } from "@/lib/db";
import { brl, dataBR, divisaoJuros, hojeISO, mesAtual, somaMeses, statusCobranca } from "@/lib/finance";
import { criarRepasse, listarRepasses } from "@/lib/repasse";

export const Route = createFileRoute("/repasses")({
  head: () => ({
    meta: [
      { title: "Repasses — Meu Controle de Empréstimos" },
      { name: "description", content: "Dinheiro entregue a intermediários que pagam juros mensais, com a divisão entre você e o sócio." },
      { property: "og:title", content: "Repasses — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Controle de repasses a intermediários e divisão dos juros." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { cliente?: string } =>
    typeof s["cliente"] === "string" ? { cliente: s["cliente"] } : {},
  component: RepassesPage,
});

const campo = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

function RepassesPage() {
  const { session, carregando } = useProtegido();
  const ok = !!session;
  const emprestimos = useEmprestimos(ok);
  const clientes = useClientes(ok);
  const amortizacoes = useAmortizacoes(ok);
  const amort = amortizacoes.data ?? [];
  const proximoMes = somaMeses(mesAtual(), 1);
  const cobrancas = useCobrancas(ok);
  useSincronizacao(ok);
  const socios = useQuery({ queryKey: ["socios"], queryFn: listarSocios, enabled: ok });
  const repasses = useQuery({ queryKey: ["repasses"], queryFn: listarRepasses, enabled: ok });
  const invalidar = useInvalidarTudo();

  const [f, setF] = useState({
    intermediario: "", telefone: "", cliente_final: "", valor: "", taxa: "", data: hojeISO(), dia: "10", socio_id: "", taxa_socio: "10", base: "" as EscolhaBase | "",
  });
  const { cliente: clienteId } = Route.useSearch();
  const clienteSel = clienteId ? clientes.data?.find((c) => c.id === clienteId) : undefined;
  useEffect(() => {
    if (clienteSel) setF((v) => ({ ...v, intermediario: clienteSel.nome, telefone: clienteSel.telefone ?? "" }));
  }, [clienteSel?.id]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (carregando || !session || emprestimos.isLoading || repasses.isLoading) return <Carregando />;

  const num = (s: string) => Number(s.replace(",", ".")) || 0;
  const previa = divisaoJuros({
    valor_principal: num(f.valor), taxa_juros_mensal: num(f.taxa), socio_id: f.socio_id || null, taxa_socio: num(f.taxa_socio),
    base_juros: f.base ? baseDaEscolha(f.base) : null,
  });

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (f.intermediario.trim().length < 2) { toast.error("Informe quem pegou o dinheiro."); return; }
    if (num(f.valor) <= 0 || num(f.taxa) <= 0) { toast.error("Informe valor e juros."); return; }
    const dia = Math.round(num(f.dia));
    if (dia < 1 || dia > 31) { toast.error("Dia de vencimento entre 1 e 31."); return; }
    if (!f.base) { toast.error("Escolha a base de cálculo dos juros."); return; }
    if (f.socio_id && num(f.taxa_socio) > num(f.taxa)) { toast.error("A parte do sócio não pode passar do juros total."); return; }
    try {
      await criarRepasse({
        cliente_id: clienteSel?.id ?? null,
        intermediario: f.intermediario, telefone: f.telefone, cliente_final: f.cliente_final, valor: num(f.valor), taxa: num(f.taxa),
        data: f.data, dia, socio_id: f.socio_id || null, taxa_socio: num(f.taxa_socio), base_juros: baseDaEscolha(f.base),
      });
      setF({ ...f, intermediario: "", telefone: "", cliente_final: "", valor: "", base: "" });
      invalidar();
      repasses.refetch();
      toast.success("Repasse cadastrado. A cobrança mensal já entra no sistema.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    }
  };

  const finais = new Map((repasses.data ?? []).map((r) => [r.id, r.cliente_final]));
  const lista = (emprestimos.data ?? []).filter((e) => finais.has(e.id));
  const ativos = lista.filter((e) => e.status === "ativo");
  const tot = ativos.reduce(
    (t, e) => { const d = divisaoJuros(e, amort, proximoMes); return { cap: t.cap + e.valor_principal, eu: t.eu + d.credor, socio: t.socio + d.socio }; },
    { cap: 0, eu: 0, socio: 0 },
  );

  return (
    <AppShell titulo="Repasses" subtitulo="Dinheiro na mão de quem empresta por conta própria">
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-card p-4 text-xs">
        <div><p className="text-muted-foreground">Na rua</p><p className="font-semibold">{brl(tot.cap)}</p></div>
        <div><p className="text-muted-foreground">Sua parte/mês</p><p className="font-semibold text-success">{brl(tot.eu)}</p></div>
        <div><p className="text-muted-foreground">Sócios/mês</p><p className="font-semibold">{brl(tot.socio)}</p></div>
      </div>

      <form onSubmit={salvar} className="space-y-2 rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{clienteSel ? "Empréstimo passado" : "Novo repasse"}</p>
        {clienteSel && (
          <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
            Cliente: <b>{clienteSel.nome}</b> (cadastro existente). Os empréstimos anteriores dele não mudam.
          </p>
        )}
        <input className={campo} placeholder="Quem pegou o dinheiro (te paga os juros)" value={f.intermediario} onChange={set("intermediario")} disabled={!!clienteSel} />
        <input className={campo} placeholder="WhatsApp dele (opcional)" value={f.telefone} onChange={set("telefone")} />
        <input className={campo} placeholder="Cliente final dele (opcional)" value={f.cliente_final} onChange={set("cliente_final")} />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-muted-foreground">Valor entregue (R$)<input className={campo} inputMode="decimal" value={f.valor} onChange={set("valor")} /></label>
          <label className="text-[11px] text-muted-foreground">Juros que ele te paga (% mês)<input className={campo} inputMode="decimal" value={f.taxa} onChange={set("taxa")} /></label>
          <label className="text-[11px] text-muted-foreground">Data<input type="date" className={campo} value={f.data} onChange={set("data")} /></label>
          <label className="text-[11px] text-muted-foreground">Dia do vencimento<input className={campo} inputMode="numeric" value={f.dia} onChange={set("dia")} /></label>
          <label className="text-[11px] text-muted-foreground">De quem é o dinheiro
            <select className={campo} value={f.socio_id} onChange={set("socio_id")}>
              <option value="">Meu</option>
              {(socios.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </label>
          {f.socio_id && (
            <label className="text-[11px] text-muted-foreground">Parte do sócio (% mês)<input className={campo} inputMode="decimal" value={f.taxa_socio} onChange={set("taxa_socio")} /></label>
          )}
        </div>
        <label className="block text-[11px] text-muted-foreground">Base de cálculo dos juros
          <select className={campo} value={f.base} onChange={set("base")}>
            <option value="">Escolha…</option>
            {opcoesBaseContrato.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </select>
        </label>
        {f.base && f.base !== "nao_definida" && num(f.valor) > 0 && (
          <p className="rounded-lg bg-muted p-2 text-[11px]">{textoBaseJuros(f.base, num(f.valor), num(f.taxa))}</p>
        )}
        {previa.total > 0 && (
          <p className="text-xs text-muted-foreground">
            Juros/mês {brl(previa.total)} → você <b className="text-success">{brl(previa.credor)}</b>
            {f.socio_id && <> · sócio <b>{brl(previa.socio)}</b></>}
          </p>
        )}
        <button className="w-full rounded-lg bg-primary py-2 text-xs font-semibold text-primary-foreground">Cadastrar repasse</button>
      </form>

      {lista.length === 0 && <p className="text-center text-xs text-muted-foreground">Nenhum repasse cadastrado ainda.</p>}
      {lista.map((e) => {
        const d = divisaoJuros(e, amort, proximoMes);
        const nome = clientes.data?.find((c) => c.id === e.cliente_id)?.nome ?? "—";
        const socio = socios.data?.find((s) => s.id === e.socio_id)?.nome;
        const aberta = (cobrancas.data ?? []).filter((c) => c.emprestimo_id === e.id && !c.data_pagamento).sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento))[0];
        return (
          <div key={e.id} className="space-y-2 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium">{nome}</p>
                {finais.get(e.id) && <p className="text-[11px] text-muted-foreground">Cliente final: {finais.get(e.id)}</p>}
                <p className="text-[11px] text-muted-foreground">{socio ? `Dinheiro de ${socio}` : "Dinheiro seu"} · desde {dataBR(e.data_emprestimo)}</p>
              </div>
              {e.status === "renegociado" ? <span className="text-[10px] font-bold uppercase text-primary">Renegociado</span> : e.status === "quitado" ? <span className="text-[10px] font-bold uppercase text-muted-foreground">Quitado</span> : aberta && <StatusBadge status={statusCobranca(aberta)} />}
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div><p className="text-muted-foreground">Valor</p><p className="font-semibold">{brl(e.valor_principal)}</p></div>
              <div><p className="text-muted-foreground">Você ({(e.taxa_juros_mensal - (e.socio_id ? Number(e.taxa_socio) || 0 : 0)).toLocaleString("pt-BR")}%)</p><p className="font-semibold text-success">{brl(d.credor)}</p></div>
              <div><p className="text-muted-foreground">Sócio ({e.socio_id ? Number(e.taxa_socio) || 0 : 0}%)</p><p className="font-semibold">{brl(d.socio)}</p></div>
            </div>
            {aberta && e.status === "ativo" && <p className="text-[11px] text-muted-foreground">Próximo juros: {brl(aberta.valor_previsto)} em {dataBR(aberta.data_vencimento)} — registre o pagamento em Empréstimos.</p>}
          </div>
        );
      })}
    </AppShell>
  );
}
