import { createFileRoute } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { useState } from "react";

export const Route = createFileRoute("/acesso")({
  head: () => ({
    meta: [
      { title: "Entrar com código — Juros em Dia" },
      { name: "description", content: "Acesse sua formalização usando o código recebido do credor, sem cadastro." },
      { property: "og:title", content: "Entrar com código — Juros em Dia" },
      { property: "og:description", content: "Acesso do cliente pelo código, sem criar conta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Acesso,
});

function Acesso() {
  const [codigo, setCodigo] = useState("");
  const limpo = codigo.trim().replace(/^.*\/f\//, "").replace(/[^\w-]/g, "");
  return (
    <div className="min-h-screen bg-gradient-to-b from-primary/10 to-background px-5 py-10 font-sans text-foreground">
      <form
        className="mx-auto max-w-sm rounded-2xl border border-border bg-card p-6 text-center"
        onSubmit={(e) => {
          e.preventDefault();
          if (!limpo) return;
          sessionStorage.setItem(`acesso:${limpo}`, "1");
          window.location.assign(`/f/${limpo}`);
        }}
      >
        <KeyRound className="mx-auto size-8 text-primary" />
        <h1 className="mt-3 text-2xl font-bold tracking-tight">Entre sem cadastro</h1>
        <p className="mt-1 text-sm text-muted-foreground">Use o código ou link recebido do seu credor. Não precisa criar conta.</p>
        <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código de acesso" className="mt-5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" />
        <button disabled={!limpo} className="mt-3 w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">Entrar com código</button>
        <a href="/auth?modo=criar" className="mt-4 block text-xs text-primary">Prefere criar uma conta? Criar cadastro</a>
      </form>
    </div>
  );
}
