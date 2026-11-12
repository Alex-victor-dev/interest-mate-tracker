import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { aceitarConvite } from "@/lib/socio.functions";

export const Route = createFileRoute("/convite/$token")({
  head: () => ({
    meta: [
      { title: "Convite de sócio — Meu Controle de Empréstimos" },
      { name: "description", content: "Crie sua conta para acompanhar os empréstimos feitos com o seu capital." },
      { property: "og:title", content: "Convite de sócio" },
      { property: "og:description", content: "Acompanhe os empréstimos feitos com o seu dinheiro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConvitePage,
});

function ConvitePage() {
  const { token } = Route.useParams();
  const { session, carregando } = useAuth();
  const navigate = useNavigate();
  const aceitar = useServerFn(aceitarConvite);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const entrar = () => {
    sessionStorage.setItem("convite", token);
    navigate({ to: "/auth" });
  };
  const confirmar = async () => {
    setEnviando(true);
    setErro(null);
    try {
      await aceitar({ data: { token } });
      sessionStorage.removeItem("convite");
      navigate({ to: "/meu-painel", replace: true });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao aceitar convite");
      setEnviando(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 font-sans">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-5 text-center">
        <h1 className="text-lg font-bold">Você foi convidado como sócio</h1>
        <p className="text-xs text-muted-foreground">
          Com uma conta você acompanha os empréstimos feitos com o seu capital: quem pegou, quanto, sua parte nos juros e quem está em atraso.
        </p>
        {erro && <p className="text-xs text-destructive">{erro}</p>}
        {carregando ? null : session ? (
          <button disabled={enviando} onClick={confirmar} className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">
            {enviando ? "Confirmando…" : "Aceitar e ver meu painel"}
          </button>
        ) : (
          <button onClick={entrar} className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground">
            Criar conta ou entrar
          </button>
        )}
      </div>
    </div>
  );
}
