import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/finance";
import { linkLembrete, telefoneWhatsApp } from "@/lib/lembretes";

export function PedidosEmprestimo({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const pedidos = useQuery({
    queryKey: ["solicitacoes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("solicitacoes")
        .select("id, nome, telefone, valor, status, created_at")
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

  const lista = pedidos.data ?? [];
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
      <div className="divide-y divide-border rounded-xl border border-border bg-card">
        {lista.length === 0 && <p className="p-4 text-xs text-muted-foreground">Nenhum pedido novo.</p>}
        {lista.map((p) => {
          const tel = telefoneWhatsApp(p.telefone);
          const primeiro = p.nome.split(/\s+/)[0];
          const msg = `Olá, ${primeiro}! Recebi seu pedido de empréstimo de ${brl(Number(p.valor))}. Vamos conversar?`;
          return (
            <div key={p.id} className="space-y-2 p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{p.nome}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {brl(Number(p.valor))} · {new Date(p.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                </div>
                {tel && (
                  <a href={linkLembrete(tel, msg)} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg bg-success px-2.5 py-1.5 text-[11px] font-semibold text-success-foreground">
                    <MessageCircle className="size-3.5" /> Responder
                  </a>
                )}
              </div>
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
