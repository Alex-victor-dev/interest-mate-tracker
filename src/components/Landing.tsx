import { Link } from "@tanstack/react-router";
import { BarChart3, CalendarCheck, ChevronRight, Users } from "lucide-react";

const recursos = [
  { i: Users, t: "Clientes e contratos", d: "Cadastre clientes, registre empréstimos e guarde os documentos assinados com acesso restrito." },
  { i: CalendarCheck, t: "Cobranças e vencimentos", d: "Veja o que vence, o que está em atraso e o que já foi pago, e envie lembretes pelo WhatsApp." },
  { i: BarChart3, t: "Visão do negócio", d: "Capital emprestado, juros do mês, previsão e relatório mensal para acompanhar seus resultados." },
];
const passos = [
  "Crie sua conta e cadastre seus clientes.",
  "Registre empréstimos ou envie uma proposta para o cliente conferir, anexar os documentos e aceitar pelo link.",
  "Acompanhe juros, vencimentos e pagamentos pelo painel.",
];

export function Landing() {
  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <span className="flex items-center gap-2 text-base font-bold tracking-tight">
            <BarChart3 className="size-5 text-primary" /> Juros em Dia
          </span>
          <nav className="flex items-center gap-4 text-sm">
            <a href="#como-funciona" className="hidden text-muted-foreground sm:inline">Como funciona</a>
            <a href="#recursos" className="hidden text-muted-foreground sm:inline">Recursos</a>
            <Link to="/auth" className="text-muted-foreground">Entrar</Link>
            <a href="/auth?modo=criar" className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground">Criar minha conta</a>
          </nav>
        </div>
      </header>

      <section className="bg-gradient-to-b from-primary/10 to-background">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 md:grid-cols-2 md:py-20">
          <div>
            <h1 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">
              Seus empréstimos organizados. <span className="text-primary">Seu tempo de volta.</span>
            </h1>
            <p className="mt-4 max-w-md text-base text-muted-foreground">
              Organize clientes, empréstimos, contratos, cobranças e pagamentos em um só lugar — pensado para quem empresta dinheiro.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="/auth?modo=criar" className="inline-flex items-center gap-1 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
                Começar agora <ChevronRight className="size-4" />
              </a>
              <a href="#como-funciona" className="rounded-xl border border-border bg-card px-5 py-3 text-sm font-medium">Ver como funciona</a>
            </div>
          </div>
          <Previa />
        </div>
      </section>

      <section id="recursos" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-12">
        <h2 className="text-2xl font-bold tracking-tight">Recursos</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {recursos.map(({ i: I, t, d }) => (
            <div key={t} className="rounded-xl border border-border bg-card p-5">
              <span className="inline-flex rounded-lg bg-primary/10 p-2 text-primary"><I className="size-5" /></span>
              <h3 className="mt-3 font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-16 px-4 pb-16">
        <h2 className="text-2xl font-bold tracking-tight">Como funciona</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {passos.map((p, n) => (
            <li key={p} className="rounded-xl border border-border bg-card p-5 text-sm">
              <span className="mb-2 flex size-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n + 1}</span>
              {p}
            </li>
          ))}
        </ol>
        <div className="mt-10 rounded-2xl bg-primary p-6 text-center text-primary-foreground">
          <p className="text-lg font-semibold">Pronto para organizar seus empréstimos?</p>
          <a href="/auth?modo=criar" className="mt-4 inline-block rounded-xl bg-background px-5 py-3 text-sm font-semibold text-foreground">Criar minha conta</a>
        </div>
      </section>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">Juros em Dia</footer>
    </div>
  );
}

function Previa() {
  const linhas = [
    ["Cliente A (exemplo)", "R$ 5.000", "Em dia"],
    ["Cliente B (exemplo)", "R$ 2.000", "Pago"],
    ["Cliente C (exemplo)", "R$ 3.500", "Vence dia 10"],
  ];
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-xl">
      <p className="mb-3 inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">Prévia com dados de exemplo</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-muted p-3"><p className="text-[10px] uppercase text-muted-foreground">Empréstimos ativos</p><p className="text-xl font-bold">3</p></div>
        <div className="rounded-xl bg-muted p-3"><p className="text-[10px] uppercase text-muted-foreground">Juros do mês</p><p className="text-xl font-bold text-success">R$ 1.050</p></div>
      </div>
      <div className="mt-3 divide-y divide-border text-xs">
        {linhas.map(([n, v, s]) => (
          <div key={n} className="flex items-center justify-between py-2">
            <span>{n}</span><span className="text-muted-foreground">{v}</span>
            <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">{s}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
