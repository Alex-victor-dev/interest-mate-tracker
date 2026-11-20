import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { usePerfilCredor } from "@/hooks/useDados";
import { brl, jurosMensal } from "@/lib/finance";
import { linkLembrete, telefoneWhatsApp } from "@/lib/lembretes";

/** Dias desde que o pedido chegou. */
const diasEsperando = (criadoEm: string) =>
  Math.floor((Date.now() - Date.parse(criadoEm)) / 86400000);

export function PedidosEmprestimo({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const perfil = usePerfilCredor();
  const pedidos = useQuery({
    queryKey: ["solicitacoes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("solicitacoes")
        .select("id, nome, telefone, valor, status, created_at, indicador:clientes(nome)")
        .eq("status", "nova")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 60000,
  });
  const link = typeof window !== "undefined" ? `${window.location.origin}/pedir/${userId}` : "";

  const marcar = async (id: string, status: "atendida" | "recusada") => {
    const { error } = await supabase.from("solicitacoes").update({ status }).eq("id", id);
    if (error) {
      toast.error("Não foi possível salvar.");
      return;
    }
    qc.invalidateQueries({ queryKey: ["solicitacoes"] });
  };

  const taxa = perfil.data?.taxa_padrao ?? null;
  const dia = perfil.data?.dia_vencimento_padrao ?? null;

  const lista = [...(pedidos.data ?? [])].sort(
    (a, b) => diasEsperando(b.created_at) - diasEsperando(a.created_at),
  );

  return (
    <section>
      <h2 className="text-sm font-semibold">
        Pedidos de empréstimo {lista.length > 0 && <span className="ml-1 rounded-full bg-destructive px-2 text-[10px] text-destructive-foreground">{lista.length} novo{lista.length > 1 ? "s" : ""}</span>}
      </h2>
      <div className="mb-2 mt-1 flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-[11px]">
        <span className="min-w-0 flex-1 truncate">Seu link: {link}</span>
        <button onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copiado."))} className="rounded-md border border-border bg-card px-2 py-1 font-semibold">
          Copiar
        </button>
      </div>
      {!taxa && (
        <p className="mb-2 rounded-lg bg-warning/10 p-2 text-[11px] text-warning">
          Defina seus juros ao mês em Formalização → Meus dados de credor para a resposta sair pronta com as condições.
        </p>
      )}
      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {lista.length === 0 && <p className="p-4 text-xs text-muted-foreground">Nenhum pedido novo.</p>}
        {lista.map((p) => {
          const tel = telefoneWhatsApp(p.telefone);
          const primeiro = p.nome.split(/\s+/)[0];
          const valor = Number(p.valor);
          const juros = taxa === null ? null : jurosMensal({ valor_principal: valor, taxa_juros_mensal: taxa });
          const msg = juros === null
            ? `Olá, ${primeiro}! Recebi seu pedido de empréstimo de ${brl(valor)}. Vamos conversar?`
            : `Olá, ${primeiro}! Recebi seu pedido de empréstimo de ${brl(valor)}. Ficaria assim: ${brl(juros)} de juros por mês (${taxa}% ao mês)${dia ? `, vencendo todo dia ${dia}` : ""}. Você paga só os juros e o valor fica com você até decidir quitar.`;
          const esperando = diasEsperando(p.created_at);
          return (
            <div key={p.id} className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{p.nome}</p>{p.indicador?.nome && <p className="text-[11px] font-semibold text-primary">Indicado por: {p.indicador.nome}</p>}
                  <p className="text-[11px] text-muted-foreground">
                    {brl(valor)} · {new Date(p.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                  {esperando >= 1 && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-destructive">
                      <AlertTriangle className="size-3" /> Sem resposta há {esperando} dia{esperando > 1 ? "s" : ""}
                    </p>
                  )}
                </div>
                {tel && (
                  <a href={linkLembrete(tel, msg)} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 rounded-lg bg-success px-2.5 py-1.5 text-[11px] font-semibold text-success-foreground">
                    <MessageCircle className="size-3.5" /> Responder
                  </a>
                )}
              </div>
              {juros !== null && (
                <p className="rounded-lg bg-muted p-2 text-[11px]">
                  Proposta pronta: <strong>{brl(juros)}</strong> de juros por mês ({taxa}% ao mês)
                  {dia ? ` · vence dia ${dia}` : ""} · total com juros {brl(valor + juros)}
                </p>
              )}
              <div className="flex gap-2 text-[11px]">
                <Link to="/formalizacao" onClick={() => marcar(p.id, "atendida")} className="flex-1 rounded-lg bg-primary py-1.5 text-center font-semibold text-primary-foreground">
                  Criar proposta
                </Link>
                <button onClick={() => marcar(p.id, "atendida")} className="flex-1 rounded-lg border border-border py-1.5">Já atendi</button>
                <button onClick={() => marcar(p.id, "recusada")} className="flex-1 rounded-lg border border-border py-1.5 text-destructive">Recusar</button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
