import { Link, useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

function iniciais(email?: string | null) {
  if (!email) return "??";
  const nome = email.split("@")[0] ?? "";
  return (nome.slice(0, 2) || "??").toUpperCase();
}

export function AppShell({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
}) {
  const { usuario } = useAuth();
  const navigate = useNavigate();

  const sair = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="min-h-screen bg-background pb-24 font-sans text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-card px-4 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight">{titulo}</h1>
            <p className="text-xs text-muted-foreground">{subtitulo}</p>
          </div>
          <button
            onClick={sair}
            title="Sair"
            className="flex h-10 items-center gap-2 rounded-full border border-border bg-muted px-3 text-xs font-semibold"
          >
            {iniciais(usuario?.email)}
            <LogOut className="size-3.5 text-muted-foreground" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 p-4">{children}</main>

      <nav className="fixed bottom-0 left-0 right-0 z-20 flex h-16 items-center justify-around border-t border-border bg-card px-2">
        <NavItem to="/" rotulo="DASHBOARD" />
        <NavItem to="/clientes" rotulo="CLIENTES" />
        <Link
          to="/emprestimos"
          search={{ novo: "1" }}
          className="-mt-10 flex size-12 items-center justify-center rounded-full border-4 border-background bg-secondary text-xl text-secondary-foreground shadow-lg"
          aria-label="Novo empréstimo"
        >
          +
        </Link>
        <NavItem to="/emprestimos" rotulo="EMPRÉSTIMOS" />
        <button
          onClick={sair}
          className="flex flex-col items-center gap-1 text-muted-foreground"
        >
          <span className="text-[10px] font-bold tracking-tighter">SAIR</span>
        </button>
      </nav>
    </div>
  );
}

function NavItem({ to, rotulo }: { to: "/" | "/clientes" | "/emprestimos"; rotulo: string }) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: to === "/" }}
      className="flex flex-col items-center gap-1 text-muted-foreground"
      activeProps={{ className: "flex flex-col items-center gap-1 text-primary" }}
    >
      <span className="text-[10px] font-bold tracking-tighter">{rotulo}</span>
    </Link>
  );
}

export function StatusBadge({ status }: { status: "pendente" | "pago" | "atrasado" }) {
  const estilos = {
    pago: "bg-success/10 text-success",
    atrasado: "bg-destructive/10 text-destructive",
    pendente: "bg-warning/10 text-warning",
  } as const;
  const rotulos = { pago: "Pago", atrasado: "Atrasado", pendente: "Pendente" } as const;
  return (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-tighter ${estilos[status]}`}
    >
      {rotulos[status]}
    </span>
  );
}
