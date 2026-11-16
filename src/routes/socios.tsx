import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { painelSocio } from "@/lib/socio.functions";
import { toast } from "sonner";

import { AppShell, Carregando } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { useAmortizacoes, useEmprestimos } from "@/hooks/useDados";
import { criarSocio, excluirSocio, listarSocios } from "@/lib/db";
import { brl, divisaoJuros, mesAtual, somaMeses } from "@/lib/finance";

const proximoMes = somaMeses(mesAtual(), 1);

export const Route = createFileRoute("/socios")({
  head: () => ({
    meta: [
      { title: "Sócios — Meu Controle de Empréstimos" },
      { name: "description", content: "Cadastre sócios que entram com capital e envie o link de acesso ao painel deles." },
      { property: "og:title", content: "Sócios — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Sócios que emprestam capital e acompanham seus empréstimos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SociosPage,
});

const campo = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

function SociosPage() {
  const { session, carregando } = useProtegido();
  const qc = useQueryClient();
  const socios = useQuery({ queryKey: ["socios"], queryFn: listarSocios, enabled: !!session });
  const emprestimos = useEmprestimos(!!session);
  const amortizacoes = useAmortizacoes(!!session);
  const buscarPainel = useServerFn(painelSocio);
  const painel = useQuery({ queryKey: ["painel-socio"], queryFn: () => buscarPainel(), enabled: !!session });
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");

  if (carregando || !session || socios.isLoading) return <Carregando />;

  const adicionar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (nome.trim().length < 2) {
      toast.error("Informe o nome do sócio.");
      return;
    }
    try {
      await criarSocio({ nome: nome.trim(), telefone });
      setNome("");
      setTelefone("");
      qc.invalidateQueries({ queryKey: ["socios"] });
      toast.success("Sócio cadastrado. Copie o link e envie para ele.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    }
  };

  const link = (token: string) => `${window.location.origin}/convite/${token}`;

  return (
    <AppShell titulo="Sócios" subtitulo="Quem entra com o capital e acompanha pelo link">
      <form onSubmit={adicionar} className="space-y-2 rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">Novo sócio</p>
        <input className={campo} placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
        <input className={campo} placeholder="WhatsApp (opcional)" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        <button className="w-full rounded-lg bg-primary py-2 text-xs font-semibold text-primary-foreground">Cadastrar e gerar link</button>
        <p className="text-[11px] text-muted-foreground">
          Depois, na tela Empréstimos, toque em "De quem é o dinheiro" para ligar o empréstimo ao sócio e definir a parte dele.
        </p>
      </form>

      {(socios.data ?? []).map((s) => {
        const meus = (emprestimos.data ?? []).filter((e) => e.socio_id === s.id);
        const ativos = meus.filter((e) => e.status === "ativo");
        const repassados = (painel.data?.linhas ?? []).filter((l) => l.status === "ativo" && l.origem_socio_id === s.id);
        const capitalRepasse = repassados.reduce((t, l) => t + l.valor, 0);
        const capital = ativos.reduce((t, e) => t + e.valor_principal, 0) + capitalRepasse;
        const parteMes = ativos.reduce((t, e) => t + divisaoJuros(e, amortizacoes.data ?? [], proximoMes).socio, 0) + repassados.reduce((t, l) => t + l.juros_origem_mes, 0);
        const minhaMes = ativos.reduce((t, e) => t + divisaoJuros(e, amortizacoes.data ?? [], proximoMes).credor, 0) + repassados.reduce((t, l) => t + l.juros_seus_mes, 0);
        return (
          <div key={s.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium">{s.nome}</p>
                <p className="text-[11px] text-muted-foreground">
                  {s.socio_user_id ? "Conta criada — já vê o painel" : "Ainda não criou a conta"}
                </p>
              </div>
              <button
                aria-label="Excluir sócio"
                onClick={async () => {
                  if (!confirm(`Excluir ${s.nome}? Os empréstimos dele voltam a ser seus.`)) return;
                  await excluirSocio(s.id);
                  qc.invalidateQueries();
                }}
                className="text-muted-foreground"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div><p className="text-muted-foreground">Capital ativo</p><p className="font-semibold">{brl(capital)}</p></div>
              <div><p className="text-muted-foreground">Parte dele/mês</p><p className="font-semibold">{brl(parteMes)}</p></div>
              <div><p className="text-muted-foreground">Sua parte/mês</p><p className="font-semibold text-success">{brl(minhaMes)}</p></div>
            </div>
            {capitalRepasse > 0 && (
              <p className="text-[11px] text-muted-foreground">Inclui {brl(capitalRepasse)} em {repassados.length} empréstimo(s) do Painel do sócio, cobrados por outro responsável.</p>
            )}
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(link(s.convite_token));
                toast.success("Link copiado. Envie para o sócio.");
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-border py-2 text-xs font-medium"
            >
              <Copy className="size-3.5" /> Copiar link de acesso
            </button>
          </div>
        );
      })}
    </AppShell>
  );
}
