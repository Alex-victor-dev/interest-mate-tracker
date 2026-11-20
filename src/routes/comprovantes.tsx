import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { confirmarComprovante, listarComprovantes, recusarComprovante } from "@/lib/comprovantes.functions";
import { brl, dataBR, nomeMes } from "@/lib/finance";

export const Route = createFileRoute("/comprovantes")({
  head: () => ({
    meta: [
      { title: "Comprovantes — Meu Controle de Empréstimos" },
      { name: "description", content: "Revise os comprovantes de pagamento enviados pelos clientes e confirme ou recuse o recebimento." },
      { property: "og:title", content: "Comprovantes — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Comprovantes de pagamento aguardando sua confirmação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComprovantesPage,
});

type Item = Awaited<ReturnType<typeof listarComprovantes>>[number];

function ComprovantesPage() {
  const { session, carregando } = useProtegido();
  const buscar = useServerFn(listarComprovantes);
  const lista = useQuery({ queryKey: ["comprovantes"], queryFn: () => buscar(), enabled: !!session });
  if (carregando || !session || lista.isLoading) return <Carregando />;
  const itens = lista.data ?? [];
  const pendentes = itens.filter((i) => i.status === "aguardando");
  const revisados = itens.filter((i) => i.status !== "aguardando");
  return (
    <AppShell titulo="Comprovantes" subtitulo="Pagamentos informados pelos clientes">
      {lista.isError && <p className="text-sm text-destructive">Não foi possível carregar os comprovantes.</p>}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Aguardando sua confirmação ({pendentes.length})</h2>
        {pendentes.length === 0 && <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">Nenhum comprovante aguardando.</p>}
        {pendentes.map((i) => <Cartao key={i.id} i={i} />)}
      </section>
      {revisados.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Revisados</h2>
          {revisados.map((i) => <Cartao key={i.id} i={i} />)}
        </section>
      )}
      <p className="text-[11px] text-muted-foreground">Um comprovante não é pagamento: nada muda nas cobranças, no saldo ou na parte dos sócios até você confirmar o recebimento.</p>
    </AppShell>
  );
}

function Cartao({ i }: { i: Item }) {
  const qc = useQueryClient();
  const confirmar = useServerFn(confirmarComprovante);
  const recusar = useServerFn(recusarComprovante);
  const [ocupado, setOcupado] = useState(false);
  const [recusando, setRecusando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const total = i.juros + i.amortizacao;
  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    try {
      await f();
      toast.success(ok);
      await Promise.all(["comprovantes", "comprovantes-aviso", "cobrancas", "amortizacoes"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível concluir."); }
    finally { setOcupado(false); }
  };
  const cor = i.status === "aguardando" ? "bg-warning/10 text-warning" : i.status === "confirmado" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive";
  const rotulo = i.status === "aguardando" ? "Aguardando" : i.status === "confirmado" ? "Confirmado" : "Recusado";
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">{i.cliente}</p>
          <p className="text-[11px] text-muted-foreground">
            {i.emprestimo ? `Empréstimo de ${brl(i.emprestimo.valor)} · ${i.emprestimo.taxa}% · desde ${dataBR(i.emprestimo.data)}` : "Empréstimo"}
          </p>
          {!i.cobranca && <p className="text-[11px] font-semibold text-success">Amortização independente (só principal)</p>}
          {i.cobranca && <p className="text-[11px] capitalize text-muted-foreground">Cobrança de {nomeMes(i.cobranca.mes)} · vence {dataBR(i.cobranca.vencimento)} · {brl(i.cobranca.previsto)}</p>}
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${cor}`}>{rotulo}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <Info r="Valor informado" v={brl(total)} />
        <Info r="Data / forma" v={`${dataBR(i.data)} · ${i.forma}`} />
        <Info r="Juros do período" v={brl(i.juros)} />
        <Info r="Amortização" v={i.amortizacao > 0 ? brl(i.amortizacao) : "Nenhuma"} />
      </div>
      {i.lidos && (
        <div className="rounded-lg border border-border bg-muted/40 p-2 text-[11px]">
          <p className="mb-1 font-semibold uppercase text-muted-foreground">Lido do comprovante (confira no arquivo)</p>
          <p>Valor: <b>{i.lidos.valor !== undefined ? brl(i.lidos.valor) : "não encontrado"}</b>{i.lidos.valor !== undefined && Math.abs(i.lidos.valor - total) > 0.009 && <span className="text-destructive"> · diferente do informado</span>}</p>
          <p>Data: <b>{i.lidos.data ? dataBR(i.lidos.data) : "não encontrada"}</b></p>
          <p>Quem pagou: <b>{i.lidos.pagador ?? "não encontrado"}</b>{i.lidos.pagadorBanco && ` · ${i.lidos.pagadorBanco}`}</p>
          <p>Quem recebeu: <b>{i.lidos.recebedor ?? "não encontrado"}</b>{i.lidos.recebedorBanco && ` · ${i.lidos.recebedorBanco}`}{i.lidos.recebedorChave && ` · chave ${i.lidos.recebedorChave}`}</p>
          {i.lidos.idTransacao && <p className="break-all">ID do Pix: {i.lidos.idTransacao}</p>}
        </div>
      )}
      {i.arquivo.url ? (
        <a href={i.arquivo.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-xs text-primary">
          <FileText className="size-3.5" /> Ver comprovante ({i.arquivo.nome})
        </a>
      ) : <p className="text-xs text-muted-foreground">Arquivo indisponível.</p>}
      {i.status === "recusado" && <p className="text-xs text-muted-foreground">Motivo: {i.motivo ?? "não informado"}</p>}
      {i.status === "aguardando" && !recusando && (
        <div className="flex gap-2">
          <button disabled={ocupado} onClick={() => agir(() => confirmar({ data: { id: i.id } }), "Recebimento confirmado e pagamento registrado")}
            className="flex-1 rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">
            {ocupado ? "Salvando…" : "Confirmar recebimento"}
          </button>
          <button disabled={ocupado} onClick={() => setRecusando(true)} className="flex-1 rounded-lg border border-border py-2.5 text-xs font-semibold">Recusar</button>
        </div>
      )}
      {i.status === "aguardando" && recusando && (
        <div className="space-y-2">
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} rows={2} placeholder="Motivo (opcional), o cliente verá"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
          <div className="flex gap-2">
            <button disabled={ocupado} onClick={() => agir(() => recusar({ data: { id: i.id, motivo } }), "Comprovante recusado")}
              className="flex-1 rounded-lg bg-destructive py-2.5 text-xs font-semibold text-destructive-foreground disabled:opacity-60">Recusar comprovante</button>
            <button onClick={() => setRecusando(false)} className="flex-1 rounded-lg border border-border py-2.5 text-xs font-semibold">Voltar</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ r, v }: { r: string; v: string }) {
  return <div className="rounded-lg bg-muted p-2"><p className="text-muted-foreground">{r}</p><p className="font-semibold">{v}</p></div>;
}
