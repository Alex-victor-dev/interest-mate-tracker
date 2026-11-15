import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Wallet, Trash2, MessageCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { brl, dataBR } from "@/lib/finance";
import { telefoneWhatsApp } from "@/lib/lembretes";

const hojeBahia = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const campo = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

/** Sócio informa quanto terá disponível e a partir de quando. */
export function CapitalDisponivelSocio({ vinculos }: { vinculos: { id: string; credor_user_id: string; responsavel: string }[] }) {
  const qc = useQueryClient();
  const [vinculo, setVinculo] = useState(vinculos[0]?.id ?? "");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hojeBahia());
  const [obs, setObs] = useState("");
  const lista = useQuery({
    queryKey: ["capital-disponivel-socio"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("capital_disponivel").select("id, socio_id, valor, data_disponivel, observacao").eq("socio_user_id", u.user?.id ?? "").order("data_disponivel");
      if (error) throw error;
      return data ?? [];
    },
  });
  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const v = vinculos.find((x) => x.id === vinculo);
    const n = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!v) { toast.error("Escolha o responsável."); return; }
    if (!(n > 0)) { toast.error("Informe um valor válido."); return; }
    if (!data) { toast.error("Informe a data."); return; }
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("capital_disponivel").insert({ socio_id: v.id, credor_user_id: v.credor_user_id, socio_user_id: u.user!.id, valor: n, data_disponivel: data, observacao: obs.trim() || null });
    if (error) { toast.error("Não foi possível salvar."); return; }
    setValor(""); setObs("");
    toast.success("Capital informado ao responsável.");
    qc.invalidateQueries({ queryKey: ["capital-disponivel-socio"] });
  };
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><Wallet className="size-4" /> Tenho capital disponível</p>
      <form onSubmit={salvar} className="grid gap-2 sm:grid-cols-2">
        {vinculos.length > 1 && (
          <select className={campo} value={vinculo} onChange={(e) => setVinculo(e.target.value)}>
            {vinculos.map((v) => <option key={v.id} value={v.id}>Para {v.responsavel}</option>)}
          </select>
        )}
        <input className={campo} inputMode="decimal" placeholder="Valor (R$)" value={valor} onChange={(e) => setValor(e.target.value)} />
        <label className="text-[11px] text-muted-foreground">Disponível a partir de
          <input type="date" className={campo} value={data} onChange={(e) => setData(e.target.value)} />
        </label>
        <input className={campo} maxLength={300} placeholder="Observação (opcional)" value={obs} onChange={(e) => setObs(e.target.value)} />
        <button className="rounded-lg bg-primary py-2 text-xs font-semibold text-primary-foreground sm:col-span-2">Avisar responsável</button>
      </form>
      {(lista.data ?? []).map((c) => (
        <div key={c.id} className="flex items-center justify-between border-t border-border pt-2 text-xs">
          <span><b>{brl(Number(c.valor))}</b> a partir de {dataBR(c.data_disponivel)} · {vinculos.find((v) => v.id === c.socio_id)?.responsavel ?? ""}</span>
          <button aria-label="Remover" className="text-muted-foreground" onClick={async () => {
            await supabase.from("capital_disponivel").delete().eq("id", c.id);
            qc.invalidateQueries({ queryKey: ["capital-disponivel-socio"] });
          }}><Trash2 className="size-4" /></button>
        </div>
      ))}
    </div>
  );
}

/** Credor vê o capital que os sócios informaram. */
export function CapitalDisponivelCredor() {
  const qc = useQueryClient();
  const lista = useQuery({
    queryKey: ["capital-disponivel-credor"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("capital_disponivel").select("id, valor, data_disponivel, observacao, socios(nome, telefone)").eq("credor_user_id", u.user?.id ?? "").order("data_disponivel");
      if (error) throw error;
      return data ?? [];
    },
    refetchInterval: 60000,
  });
  const itens = lista.data ?? [];
  if (!itens.length) return null;
  const hoje = hojeBahia();
  const totalHoje = itens.filter((c) => c.data_disponivel <= hoje).reduce((t, c) => t + Number(c.valor), 0);
  return (
    <div className="space-y-2 rounded-xl border border-success/40 bg-card p-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><Wallet className="size-4 text-success" /> Capital disponível dos sócios</p>
      {totalHoje > 0 && <p className="text-xs">Hoje: <b className="text-success">{brl(totalHoje)}</b> prontos para emprestar.</p>}
      {itens.map((c) => {
        const tel = telefoneWhatsApp(c.socios?.telefone ?? "");
        const pronto = c.data_disponivel <= hoje;
        return (
          <div key={c.id} className="flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
            <div>
              <p><b>{c.socios?.nome ?? "Sócio"}</b> · {brl(Number(c.valor))}</p>
              <p className={pronto ? "text-success" : "text-muted-foreground"}>{pronto ? "Disponível hoje — entre em contato" : `A partir de ${dataBR(c.data_disponivel)}`}</p>
              {c.observacao && <p className="text-muted-foreground">{c.observacao}</p>}
            </div>
            <div className="flex gap-2">
              {tel && <a aria-label="WhatsApp" className="text-success" target="_blank" rel="noreferrer" href={`https://wa.me/${tel}?text=${encodeURIComponent(`Olá, ${c.socios?.nome ?? ""}! Vi que você tem ${brl(Number(c.valor))} disponível. Vamos colocar para render?`)}`}><MessageCircle className="size-4" /></a>}
              <button aria-label="Dar baixa" className="text-muted-foreground" onClick={async () => {
                if (!confirm("Dar baixa nesse aviso?")) return;
                await supabase.from("capital_disponivel").delete().eq("id", c.id);
                qc.invalidateQueries({ queryKey: ["capital-disponivel-credor"] });
              }}><Trash2 className="size-4" /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
