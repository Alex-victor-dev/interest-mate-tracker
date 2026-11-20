import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { lerValor, validarSolicitacao } from "@/lib/solicitacao";
import { enviarSolicitacao } from "@/lib/solicitacao.functions";

export const Route = createFileRoute("/pedir/$codigo")({
  head: () => ({
    meta: [
      { title: "Solicitar empréstimo" },
      { name: "description", content: "Peça seu empréstimo em poucos segundos: informe o valor e seu WhatsApp." },
      { property: "og:title", content: "Solicitar empréstimo" },
      { property: "og:description", content: "Informe o valor e seu WhatsApp. Entraremos em contato." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { ind?: string } => (typeof s["ind"] === "string" ? { ind: s["ind"] } : {}),
  component: PedirPage,
});

const campo = "w-full rounded-lg border border-border bg-background px-3 py-3 text-base outline-none focus:border-primary";

function PedirPage() {
  const { codigo } = Route.useParams();
  const { ind } = Route.useSearch();
  const enviar = useServerFn(enviarSolicitacao);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [pronto, setPronto] = useState(false);

  const submeter = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const dados = { codigo, nome, telefone, valor: lerValor(valor), ...(ind && /^[0-9a-f-]{36}$/i.test(ind) ? { ind } : {}) };
    const msg = validarSolicitacao(dados);
    if (msg) return setErro(msg);
    setErro(null);
    setEnviando(true);
    try {
      await enviar({ data: dados });
      setPronto(true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível enviar.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6">
        {pronto ? (
          <div className="text-center">
            <h1 className="text-xl font-bold">Pedido enviado!</h1>
            <p className="mt-2 text-sm text-muted-foreground">Vamos falar com você pelo WhatsApp em breve.</p>
          </div>
        ) : (
          <form onSubmit={submeter} className="space-y-4">
            <div>
              <h1 className="text-xl font-bold">Solicitar empréstimo</h1>
              <p className="mt-1 text-sm text-muted-foreground">Informe o valor e seu WhatsApp. Entraremos em contato.</p>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">Quanto você precisa? (R$)</span>
              <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="1.000,00" className={campo} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">Seu nome</span>
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" className={campo} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">WhatsApp com DDD</span>
              <input value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="(71) 99999-8888" className={campo} />
            </label>
            {erro && <p className="text-sm text-destructive">{erro}</p>}
            <button disabled={enviando} className="w-full rounded-lg bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">
              <span>{enviando ? "Enviando…" : "Enviar pedido"}</span>
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
