import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Meu Controle de Empréstimos" },
      {
        name: "description",
        content:
          "Acesse o Meu Controle de Empréstimos para controlar empréstimos pessoais, juros mensais e quitações.",
      },
      { property: "og:title", content: "Entrar — Meu Controle de Empréstimos" },
      {
        property: "og:description",
        content: "Acesse seu painel de controle de empréstimos e juros mensais.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [modo, setModo] = useState<"entrar" | "criar">("entrar");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("modo") === "criar") setModo("criar");
  }, []);
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [carregando, setCarregando] = useState(false);
  const { session } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!session) return;
    const convite = sessionStorage.getItem("convite");
    const retorno = sessionStorage.getItem("retorno");
    if (retorno && /^\/(f|area-cliente)\/[\w-]+$/.test(retorno)) {
      sessionStorage.removeItem("retorno");
      window.location.replace(retorno);
    } else if (convite) navigate({ to: "/convite/$token", params: { token: convite }, replace: true });
    else navigate({ to: "/", replace: true });
  }, [session, navigate]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setCarregando(true);
    try {
      if (modo === "entrar") {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password: senha,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        toast.success("Conta criada. Você já pode usar o painel.");
      }
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível entrar");
    } finally {
      setCarregando(false);
    }
  };

  const google = async () => {
    const resultado = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (resultado.error) {
      toast.error("Não foi possível entrar com o Google");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 font-sans">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold tracking-tight">Juros em Dia</h1>
          <p className="text-xs text-muted-foreground">Gestão de Empréstimos</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <form onSubmit={enviar} className="space-y-3">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                E-mail
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Senha
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <button
              type="submit"
              disabled={carregando}
              className="w-full rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground disabled:opacity-60"
            >
              {modo === "entrar" ? "Entrar" : "Criar conta"}
            </button>
          </form>

          <button
            onClick={google}
            className="mt-3 w-full rounded-lg border border-border py-2 text-xs font-medium"
          >
            Continuar com Google
          </button>

          <button
            onClick={() => setModo(modo === "entrar" ? "criar" : "entrar")}
            className="mt-4 w-full text-[11px] font-medium text-primary"
          >
            {modo === "entrar" ? "Não tenho conta ainda" : "Já tenho uma conta"}
          </button>
        </div>
      </div>
    </div>
  );
}
