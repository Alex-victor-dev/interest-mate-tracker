import { Link, useNavigate } from "@tanstack/react-router";
import { FileUp, LayoutDashboard, LogOut, Users, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import { supabase } from "@/integrations/supabase/client";
import type { SituacaoEmp } from "@/lib/exemplos";

export function AppShell({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const sair = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="min-h-screen bg-background pb-24 font-sans text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-card px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
              Meu Controle de Empréstimos
            </p>
            <h1 className="text-lg font-bold tracking-tight">{titulo}</h1>
            <p className="text-xs text-muted-foreground">{subtitulo}</p>
          </div>
          <button
            onClick={sair}
            title="Sair"
            className="flex h-9 items-center gap-2 rounded-full border border-border bg-muted px-3 text-xs font-semibold"
          >
            Sair <LogOut className="size-3.5 text-muted-foreground" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 p-4">
        <div className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
          Modo demonstração: os valores exibidos são <b>exemplos</b>, não empréstimos reais.
        </div>
        {children}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-20 flex h-16 items-center justify-around border-t border-border bg-card px-2">
        <NavItem to="/" rotulo="Painel" icone={<LayoutDashboard className="size-5" />} />
        <NavItem to="/clientes" rotulo="Clientes" icone={<Users className="size-5" />} />
        <NavItem to="/importar" rotulo="Importar" icone={<FileUp className="size-5" />} />
        <NavItem to="/emprestimos" rotulo="Empréstimos" icone={<Wallet className="size-5" />} />
      </nav>
    </div>
  );
}

function NavItem({
  to,
  rotulo,
  icone,
}: {
  to: "/" | "/clientes" | "/emprestimos" | "/importar";
  rotulo: string;
  icone: ReactNode;
}) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: to === "/" }}
      className="flex flex-col items-center gap-1 text-muted-foreground"
      activeProps={{ className: "flex flex-col items-center gap-1 text-primary" }}
    >
      {icone}
      <span className="text-[10px] font-semibold">{rotulo}</span>
    </Link>
  );
}

export function StatusBadge({ status }: { status: SituacaoEmp }) {
  const estilos = {
    pago: "bg-success/10 text-success",
    vencido: "bg-destructive/10 text-destructive",
    pendente: "bg-warning/10 text-warning",
  } as const;
  const rotulos = { pago: "Pago", vencido: "Vencido", pendente: "Pendente" } as const;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${estilos[status]}`}>
      {rotulos[status]}
    </span>
  );
}

export function Carregando() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p className="text-xs text-muted-foreground">Carregando…</p>
    </div>
  );
}
