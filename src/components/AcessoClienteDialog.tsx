import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, KeyRound, MessageCircle, RefreshCw, ShieldOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Modal } from "@/components/Modal";
import { supabase } from "@/integrations/supabase/client";
import { gerarAcessoCliente, revogarAcessoCliente, trocarCodigoCliente } from "@/lib/areaCliente.functions";
import { telefoneWhatsApp } from "@/lib/lembretes";

/** Acesso individual do cliente à área financeira (separado do link de formalização). */
export function AcessoClienteDialog({ cliente, onFechar }: { cliente: { id: string; nome: string; telefone: string | null }; onFechar: () => void }) {
  const qc = useQueryClient();
  const chave = ["acesso-cliente", cliente.id];
  const acesso = useQuery({
    queryKey: chave,
    queryFn: async () => (await supabase.from("acessos_cliente").select("link_token, codigo, cliente_user_id, revogado_em").eq("cliente_id", cliente.id).maybeSingle()).data,
  });
  const gerar = useServerFn(gerarAcessoCliente);
  const trocar = useServerFn(trocarCodigoCliente);
  const revogar = useServerFn(revogarAcessoCliente);
  const [ocupado, setOcupado] = useState(false);

  const rodar = async (f: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    try { await f(); await qc.invalidateQueries({ queryKey: chave }); toast.success(ok); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível concluir."); }
    finally { setOcupado(false); }
  };
  const a = acesso.data;
  const link = a ? `${window.location.origin}/area-cliente/${a.link_token}` : "";
  const copiar = async (t: string, o: string) => { await navigator.clipboard.writeText(t); toast.success(`${o} copiado.`); };
  const primeiro = cliente.nome.trim().split(/\s+/)[0];
  const mensagem = a?.codigo ? `Olá, ${primeiro}! Este é o link da sua área do cliente, onde você acompanha seus contratos, cobranças e pagamentos:\n${link}\n\nSeu código de acesso: ${a.codigo}\n\nGuarde o código: ele é pessoal.` : "";
  const fone = telefoneWhatsApp(cliente.telefone);
  const whats = `https://wa.me/${fone ?? ""}?text=${encodeURIComponent(mensagem)}`;
  const d = { data: { clienteId: cliente.id } };

  return (
    <Modal titulo={`Acesso do cliente — ${cliente.nome}`} onFechar={onFechar}>
      {acesso.isLoading ? <p className="text-xs text-muted-foreground">Carregando…</p> : !a?.codigo ? (
        <>
          <p className="text-xs text-muted-foreground">
            {a?.revogado_em ? "O acesso deste cliente está revogado. Gerar de novo cria um código novo no mesmo link." : "Este cliente ainda não tem acesso à área do cliente."}
            {" "}O acesso é diferente do link de formalização: serve para o cliente acompanhar contratos, cobranças e pagamentos.
          </p>
          <button disabled={ocupado} onClick={() => rodar(() => gerar(d), "Acesso gerado.")} className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            <KeyRound className="size-4" /> Gerar acesso do cliente
          </button>
        </>
      ) : (
        <>
          <p className="rounded-lg bg-primary/10 p-2 text-xs">Envie <b>o link e o código</b> ao cliente. Ele precisa dos dois para entrar. O link é o mesmo para todos os empréstimos dele.</p>
          <div className="rounded-lg border border-border p-2">
            <p className="text-[10px] uppercase text-muted-foreground">Link pessoal</p>
            <p className="break-all text-xs">{link}</p>
            <button onClick={() => copiar(link, "Link")} className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary"><Copy className="size-3.5" /> Copiar link</button>
          </div>
          <div className="rounded-lg border border-border p-2">
            <p className="text-[10px] uppercase text-muted-foreground">Código de acesso</p>
            <p className="font-mono text-lg font-bold tracking-[0.25em]">{a.codigo}</p>
            <button onClick={() => copiar(a.codigo!, "Código")} className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary"><Copy className="size-3.5" /> Copiar código</button>
          </div>
          <a href={whats} target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-2 rounded-lg bg-success py-2.5 text-sm font-semibold text-success-foreground">
            <MessageCircle className="size-4" /> Enviar link e código pelo WhatsApp
          </a>
          {!fone && <p className="text-[11px] text-muted-foreground">Cliente sem telefone válido: o WhatsApp abre para você escolher o contato.</p>}
          <p className="text-[11px] text-muted-foreground">{a.cliente_user_id ? "O cliente já vinculou uma conta a este acesso." : "O cliente ainda não criou conta (pode entrar só com o código)."}</p>
          <div className="grid grid-cols-2 gap-2">
            <button disabled={ocupado} onClick={() => window.confirm("Trocar o código? O código atual deixa de funcionar. O link continua o mesmo.") && rodar(() => trocar(d), "Código trocado.")} className="flex items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-semibold disabled:opacity-50">
              <RefreshCw className="size-3.5" /> Trocar código
            </button>
            <button disabled={ocupado} onClick={() => window.confirm("Revogar o acesso? O código e a conta vinculada deixam de entrar. Contratos não mudam.") && rodar(() => revogar(d), "Acesso revogado.")} className="flex items-center justify-center gap-1 rounded-lg border border-destructive/40 py-2 text-xs font-semibold text-destructive disabled:opacity-50">
              <ShieldOff className="size-3.5" /> Revogar
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">Trocar ou revogar não altera contratos nem links de formalização.</p>
        </>
      )}
    </Modal>
  );
}
