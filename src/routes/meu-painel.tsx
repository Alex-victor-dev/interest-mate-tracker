import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, MessageCircle, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Carregando } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { CapitalDisponivelSocio } from "@/components/CapitalDisponivel";
import { OrigemCapitalDialog } from "@/components/OrigemCapitalDialog";
import { useProtegido } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { brl, dataBR } from "@/lib/finance";
import { lembreteSocio } from "@/lib/lembretes";
import { acordosDoSocio } from "@/lib/acordos.functions";
import { painelSocio, type LinhaSocio } from "@/lib/socio.functions";

export const Route = createFileRoute("/meu-painel")({
  head: () => ({
    meta: [
      { title: "Painel do sócio — Meu Controle de Empréstimos" },
      { name: "description", content: "Empréstimos feitos com o seu capital, sua parte nos juros e atrasos." },
      { property: "og:title", content: "Painel do sócio" },
      { property: "og:description", content: "Acompanhe seu capital emprestado e seus ganhos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MeuPainel,
});

function MeuPainel() {
  const { session, carregando } = useProtegido();
  const buscar = useServerFn(painelSocio);
  const buscarAcordos = useServerFn(acordosDoSocio);
  const [paginaAcordos,setPaginaAcordos] = useState(1);
  const acordos = useQuery({queryKey:["acordos-socio",paginaAcordos],queryFn:()=>buscarAcordos({data:{pagina:paginaAcordos}}),enabled:!!session});
  const [editando, setEditando] = useState<LinhaSocio | null>(null);
  const q = useQuery({ queryKey: ["painel-socio"], queryFn: () => buscar(), enabled: !!session, refetchInterval: 60000 });
  if (carregando || !session || q.isLoading) return <Carregando />;
  if (q.error) return <p className="p-6 text-center text-xs text-destructive">Não foi possível carregar o painel.</p>;
  const d = q.data;
  if (!d) return <Carregando />;
  const ativos = d.linhas.filter((l) => l.status === "ativo");
  const capital = ativos.reduce((t, l) => t + l.valor, 0);
  const mes = ativos.reduce((t, l) => t + l.juros_seus_mes, 0);
  const capitalSocios = ativos.filter((l) => l.origem_socio_id).reduce((t, l) => t + l.valor, 0);
  const jurosSocios = ativos.reduce((t, l) => t + l.juros_origem_mes, 0);
  const recebido = d.linhas.reduce((t, l) => t + l.recebido_socio, 0);
  const atrasados = ativos.filter((l) => l.atrasado);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="border-b border-border bg-card px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Painel do sócio</p>
            <h1 className="text-lg font-bold">{d.socio ? `Olá, ${d.nome.split(" ")[0]}` : "Sem convite"}</h1>
          </div>
          <div className="flex gap-2 text-xs">
            <Link to="/" className="rounded-full border border-border px-3 py-1.5">App</Link>
            <button onClick={() => supabase.auth.signOut()} className="rounded-full border border-border px-3 py-1.5">Sair</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-4 p-4">
        {!d.socio ? (
          <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">
            Esta conta ainda não está ligada a nenhum convite de sócio. Abra o link que você recebeu.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card rotulo="Capital emprestado" valor={brl(capital)} />
              <Card rotulo="Sua parte por mês" valor={brl(mes)} />
              <Card rotulo="Já recebido (estimado)" valor={brl(recebido)} cor="text-success" />
              <Card rotulo="Em atraso" valor={String(atrasados.length)} cor={atrasados.length ? "text-destructive" : ""} />
            </div>
            <p className="text-xs text-muted-foreground">Capital seu: {brl(capital - capitalSocios)} · Capital dos seus sócios: {brl(capitalSocios)}<br />Parte dos seus sócios por mês: {brl(jurosSocios)}</p>
            <CapitalDisponivelSocio vinculos={d.vinculos} />
            {d.linhas.length === 0 && (
              <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">Nenhum empréstimo com o seu capital ainda.</p>
            )}
            <section className="space-y-3"><h2 className="text-sm font-semibold">Seu capital nos acordos</h2>
              <p className="text-xs text-muted-foreground">Capital e juros calculados sobre recebimentos confirmados pelo responsável. Não significa transferência feita para você.</p>
              {acordos.error && <p role="alert" className="text-xs text-destructive">Não foi possível carregar seus acordos. <button onClick={()=>void acordos.refetch()}>Tentar novamente</button></p>}
              {acordos.isLoading && <p className="text-xs">Carregando acordos…</p>}
              {acordos.data?.linhas.length===0 && <p className="text-xs text-muted-foreground">Nenhum acordo com seu capital.</p>}
              {acordos.data?.linhas.map(a=><article key={a.contrato} className="rounded-xl border border-border bg-card p-4 text-xs space-y-2"><h3 className="font-semibold">Contrato #{a.contrato.slice(0,6)} · {a.quantidade} parcelas · {a.status==="quitado"?"Quitado":"Em andamento"}</h3><p>Seu capital no acordo: {brl(a.capital)} · sua taxa: {a.taxa}% ao mês.</p><p>Capital devolvido: {brl(a.parcelas.reduce((s,p)=>s+p.capitalRecebido,0))} · capital restante: {brl(a.capital-a.parcelas.reduce((s,p)=>s+p.capitalRecebido,0))} · juros disponíveis: {brl(a.parcelas.reduce((s,p)=>s+p.jurosRecebidos,0))}.</p><details><summary className="cursor-pointer font-semibold">Sua parte por parcela</summary><div className="mt-2 space-y-2">{a.parcelas.map(p=><p key={p.numero}>Parcela {p.numero} · {dataBR(p.vencimento)}: previsto capital {brl(p.capitalPrevisto)} + juros {brl(p.jurosPrevistos)}. Confirmado: capital {brl(p.capitalRecebido)} + juros {brl(p.jurosRecebidos)}.</p>)}</div></details></article>)}
              {(acordos.data?.total ?? 0)>8 && <div className="flex justify-between"><button disabled={paginaAcordos===1} onClick={()=>setPaginaAcordos(p=>p-1)}>Acordos anteriores</button><span>Página {paginaAcordos}</span><button disabled={paginaAcordos*8>=(acordos.data?.total ?? 0)} onClick={()=>setPaginaAcordos(p=>p+1)}>Mais acordos</button></div>}
            </section>
            {[...d.linhas].sort((a, b) => Number(b.atrasado) - Number(a.atrasado)).map((l) => {
              const aviso = lembreteSocio({ cliente: l.cliente, responsavel: l.responsavel_nome, telefoneResponsavel: l.responsavel_telefone, ativo: l.status === "ativo" && l.atrasado, diasAtraso: l.dias_atraso });
              return (
              <div key={l.id} className={`rounded-xl border bg-card p-4 ${l.atrasado ? "border-destructive" : "border-border"}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium">{l.cliente}</p>
                    <p className="text-[11px] text-muted-foreground">{dataBR(l.data_emprestimo)} · vence dia {l.dia_vencimento}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">Responsável: {l.responsavel_nome}</p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${l.status === "quitado" ? "bg-muted text-muted-foreground" : l.atrasado ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>
                    {l.status === "renegociado" ? "Renegociado" : l.status === "quitado" ? "Quitado" : l.atrasado ? `Atrasado ${l.dias_atraso}d` : "Em dia"}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div><p className="text-muted-foreground">Valor</p><p className="font-semibold">{brl(l.valor)}</p></div>
                  <div><p className="text-muted-foreground">Sua taxa</p><p className="font-semibold">{l.taxa_socio}% ao mês</p></div>
                  <div><p className="text-muted-foreground">Recebido/mês</p><p className="font-semibold">{brl(l.juros_socio_mes)}</p></div>
                </div>
                <div className="mt-3 space-y-2 border-t border-border pt-3">
                  <p className="text-xs text-muted-foreground">Capital de: {l.origem_socio_nome ?? "Você"}</p>
                  {l.origem_socio_id && <p className="text-xs">Seu sócio: {brl(l.juros_origem_mes)}/mês ({l.origem_taxa}%) · Você: {brl(l.juros_seus_mes)}/mês</p>}
                  {!l.repassado && l.status !== "renegociado" && <Button variant="outline" size="sm" onClick={() => setEditando(l)}><Pencil /> {l.origem_socio_id ? "Editar divisão" : "Vincular meu sócio"}</Button>}
                </div>
                {aviso && (
                  <div className="mt-4 border-t border-border pt-3">
                    {aviso.link ? (
                      <Button asChild variant="outline" size="sm" className="w-full whitespace-normal text-success">
                        <a href={aviso.link} target="_blank" rel="noreferrer"><MessageCircle /> Perguntar ao responsável</a>
                      </Button>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-[11px] text-muted-foreground">Responsável sem WhatsApp cadastrado.</p>
                        <Button variant="outline" size="sm" onClick={async () => {
                          try { await navigator.clipboard.writeText(aviso.mensagem); toast.success("Mensagem copiada."); }
                          catch { toast.error("Não foi possível copiar a mensagem."); }
                        }}><Copy /> Copiar mensagem</Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </>
        )}
      </main>
      {editando && <OrigemCapitalDialog linha={editando} fechar={() => setEditando(null)} />}
    </div>
  );
}

function Card({ rotulo, valor, cor = "" }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="text-[10px] uppercase text-muted-foreground">{rotulo}</p>
      <p className={`text-base font-bold ${cor}`}>{valor}</p>
    </div>
  );
}
