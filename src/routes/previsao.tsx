import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, Handshake, TrendingUp } from "lucide-react";

import { AppShell, Carregando } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useProtegido } from "@/hooks/useAuth";
import { useAmortizacoes, useClientes, useEmprestimos } from "@/hooks/useDados";
import { brl, previsaoMensal } from "@/lib/finance";

export const Route = createFileRoute("/previsao")({
  head: () => ({
    meta: [
      { title: "Previsão mensal — Meu Controle de Empréstimos" },
      { name: "description", content: "Previsão dos juros mensais se todos os empréstimos ativos forem pagos, com a divisão entre credor e sócios." },
      { property: "og:title", content: "Previsão mensal — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Quanto fica para você e para os sócios em um mês com todos pagando." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PrevisaoPage,
});

function PrevisaoPage() {
  const { session, carregando } = useProtegido();
  const emprestimos = useEmprestimos(!!session);
  const clientes = useClientes(!!session);
  const amortizacoes = useAmortizacoes(!!session);
  if (carregando || !session || emprestimos.isLoading || clientes.isLoading || amortizacoes.isLoading) return <Carregando />;

  if (emprestimos.isError || clientes.isError) return (
    <AppShell titulo="Previsão mensal" subtitulo="Cenário: todos pagando em dia">
      <p className="text-sm text-destructive">Não foi possível carregar a previsão.</p>
      <Button variant="outline" onClick={() => { void emprestimos.refetch(); void clientes.refetch(); }}>Tentar novamente</Button>
    </AppShell>
  );

  const previsao = previsaoMensal(emprestimos.data ?? [], amortizacoes.data ?? []);
  const nomes = new Map((clientes.data ?? []).map((c) => [c.id, c.nome]));

  return (
    <AppShell titulo="Previsão mensal" subtitulo="Cenário: todos pagando em dia">
      <section className="border-b border-border pb-6">
        <div className="mb-3 flex items-center gap-2 text-success">
          <TrendingUp className="size-5" />
          <h2 className="text-sm font-semibold">Quanto fica para você por mês</h2>
        </div>
        <p data-testid="previsao-sua" className="break-words text-4xl font-bold text-foreground">{brl(previsao.credor)}</p>
        <p className="mt-2 text-xs text-muted-foreground">{previsao.itens.length} empréstimo{previsao.itens.length === 1 ? " ativo" : "s ativos"} · sua parte dos juros</p>
      </section>

      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Juros totais por mês</p>
          <p data-testid="previsao-total" className="mt-1 break-words text-xl font-bold">{brl(previsao.total)}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Você + sócios</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Handshake className="size-3.5" /> Parte dos sócios</p>
          <p data-testid="previsao-socios" className="mt-1 break-words text-xl font-bold">{brl(previsao.socio)}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Valor que não fica com você</p>
        </div>
      </div>

      <p className="border-l-2 border-warning pl-3 text-xs leading-relaxed text-muted-foreground">
        Previsão, não saldo a receber: uma mensalidade por empréstimo ativo, mesmo se já paga neste mês. Sem principal, juros diários ou atrasos acumulados.
      </p>

      <section>
        <div className="mb-3 flex items-center gap-2">
          <CalendarDays className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">Divisão por empréstimo</h2>
        </div>
        {previsao.itens.length === 0 && <p className="py-6 text-sm text-muted-foreground">Nenhum empréstimo ativo para calcular a previsão.</p>}
        <div className="divide-y divide-border">
          {previsao.itens.map(({ emprestimo: e, total, credor, socio }) => (
            <article key={e.id} className="py-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words text-sm font-semibold">{nomes.get(e.cliente_id) ?? "Cliente não disponível"}</h3>
                <span className="shrink-0 text-xs text-muted-foreground">Dia {e.dia_vencimento}</span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">Capital {brl(e.valor_principal)} · {e.taxa_juros_mensal.toLocaleString("pt-BR")}% ao mês</p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><dt className="text-muted-foreground">Total</dt><dd className="mt-1 break-words font-semibold">{brl(total)}</dd></div>
                <div><dt className="text-muted-foreground">Sua parte</dt><dd className="mt-1 break-words font-semibold text-success">{brl(credor)}</dd></div>
                <div><dt className="text-muted-foreground">Sócio</dt><dd className="mt-1 break-words font-semibold">{brl(socio)}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </section>
    </AppShell>
  );
}