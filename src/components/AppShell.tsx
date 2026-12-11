import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, FileSignature, FileUp, Handshake, LayoutDashboard, LogOut, Users, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import { supabase } from "@/integrations/supabase/client";
import { rotuloStatus, type Cobranca } from "@/lib/finance";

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
  const revisar = useQuery({
    queryKey: ["formalizacoes-aviso"],
    refetchInterval: 60000,
    queryFn: async () =>
      (await supabase.from("formalizacoes").select("id", { count: "exact", head: true }).eq("status", "AGUARDANDO_REVISAO_ADMINISTRADOR")).count ?? 0,
  });
  const comprovantes = useQuery({
    queryKey: ["comprovantes-aviso"],
    refetchInterval: 60000,
    queryFn: async () =>
      (await supabase.from("comprovantes_pagamento").select("id", { count: "exact", head: true }).eq("status", "aguardando")).count ?? 0,
  });
  const souSocio = useQuery({
    queryKey: ["sou-socio"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return false;
      const { count } = await supabase.from("socios").select("id", { count: "exact", head: true }).eq("socio_user_id", data.user.id);
      return (count ?? 0) > 0;
    },
  });
  const sair = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="min-h-screen bg-background pb-24 font-sans text-foreground">
      <header className="sticky top-0 z-10 border-b border-border bg-card px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
              Meu Controle de Empréstimos
            </p>
            <h1 className="text-lg font-bold tracking-tight">{titulo}</h1>
            <p className="text-xs text-muted-foreground">{subtitulo}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
          <Link to="/comprovantes" className="relative flex h-9 items-center whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-semibold">
            Comprovantes
            {(comprovantes.data ?? 0) > 0 && (
              <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-[10px] font-bold text-destructive-foreground">{comprovantes.data}</span>
            )}
          </Link>
          <Link to="/indicacoes" className="flex h-9 items-center whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-semibold">Indicações</Link>
          <Link to="/acordos" className="flex h-9 items-center whitespace-nowrap rounded-full border border-border bg-muted px-3 text-xs font-semibold">Acordos</Link>
          {souSocio.data && (
            <Link to="/meu-painel" className="flex h-9 items-center whitespace-nowrap rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground">
              Painel do sócio
            </Link>
          )}
          <button
            onClick={sair}
            title="Sair"
            className="flex h-9 items-center gap-2 rounded-full border border-border bg-muted px-3 text-xs font-semibold"
          >
            Sair <LogOut className="size-3.5 text-muted-foreground" />
          </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 p-4">{children}</main>

      <nav className="fixed bottom-0 left-0 right-0 z-20 flex h-16 items-center justify-around border-t border-border bg-card px-1">
        <NavItem to="/" rotulo="Painel" icone={<LayoutDashboard className="size-5" />} />
        <NavItem to="/clientes" rotulo="Clientes" icone={<Users className="size-5" />} />
        <NavItem to="/importar" rotulo="Importar" icone={<FileUp className="size-5" />} />
        <NavItem to="/emprestimos" rotulo="Empréstimos" icone={<Wallet className="size-5" />} />
        <NavItem to="/repasses" rotulo="Repasses" icone={<ArrowLeftRight className="size-5" />} />
        <NavItem to="/socios" rotulo="Sócios" icone={<Handshake className="size-5" />} />
        <NavItem to="/formalizacao" rotulo="Formalização" aviso={revisar.data ?? 0} icone={<FileSignature className="size-5" />} />
      </nav>
    </div>
  );
}

function NavItem({
  to,
  rotulo,
  icone,
  aviso = 0,
}: {
  to: "/" | "/clientes" | "/emprestimos" | "/importar" | "/formalizacao" | "/socios" | "/repasses";
  rotulo: string;
  icone: ReactNode;
  aviso?: number;
}) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: to === "/" }}
      className="flex flex-col items-center gap-1 text-muted-foreground"
      activeProps={{ className: "flex flex-col items-center gap-1 text-primary" }}
    >
      <span className="relative">
        {icone}
        {aviso > 0 && (
          <span className="absolute -right-2 -top-1 grid size-4 place-items-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground">{aviso}</span>
        )}
      </span>
      <span className="text-[10px] font-semibold">{rotulo}</span>
    </Link>
  );
}

export function StatusBadge({ status }: { status: Cobranca["status"] }) {
  const estilos = {
    pago: "bg-success/10 text-success",
    atrasado: "bg-destructive/10 text-destructive",
    pendente: "bg-warning/10 text-warning",
  } as const;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${estilos[status]}`}>
      {rotuloStatus[status]}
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
