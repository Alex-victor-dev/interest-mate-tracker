import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell, Carregando } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { useProtegido } from "@/hooks/useAuth";
import { useAmortizacoes, useClientes, useCobrancas, useEmprestimos } from "@/hooks/useDados";
import { criarAcordo, listarAcordos, receberParcelaAcordo } from "@/lib/acordos.functions";
import { criarAcordoAgrupadoSchema, somarOrigens, capitaisDoAcordo, divisaoParcelaAcordo, resumoParcela, simularAcordo, simulacaoSchema } from "@/lib/acordos";
import { listarSocios } from "@/lib/db";
import { saldoDevedor } from "@/lib/baseJuros";
import { brl, dataBR, hojeISO, mesRef, somaMeses, valorComAtraso, vencimentoDoMes, type Cobranca, type Emprestimo } from "@/lib/finance";

export const Route = createFileRoute("/acordos")({
  validateSearch: (s: Record<string, unknown>): { emprestimo?: string; pagina?: number } => ({
    ...(typeof s["emprestimo"] === "string" ? { emprestimo: s["emprestimo"] } : {}),
    ...(typeof s["pagina"] === "number" && Number.isFinite(s["pagina"]) ? { pagina: s["pagina"] } : {}),
  }),
  head: () => ({ meta: [
    { title: "Acordos — Juros em Dia" }, { name: "description", content: "Simule e acompanhe renegociações com amortização fixa e parcelas decrescentes." },
    { property: "og:title", content: "Acordos — Juros em Dia" }, { property: "og:description", content: "Renegocie e acompanhe cada parcela, preservando o histórico." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: AcordosPage,
});

type Dados = Awaited<ReturnType<typeof listarAcordos>>;
type Parcela = Dados["parcelas"][number];
const campo = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary";
const numero = (s: string) => Number(s.trim().replace(/\./g, "").replace(",", "."));

function AcordosPage() {
  const { session, carregando } = useProtegido();
  const { emprestimo, pagina: pag } = Route.useSearch();
  const pagina = Math.max(1, Math.min(10000, Math.floor(pag ?? 1)));
  const navigate = Route.useNavigate();
  const [selecionados, setSelecionados] = useState<string[]>(emprestimo ? [emprestimo] : []);
  const [recebendo, setRecebendo] = useState<Parcela | null>(null);
  const ativo = !!session;
  const emps = useEmprestimos(ativo), clientes = useClientes(ativo), cobs = useCobrancas(ativo), amort = useAmortizacoes(ativo);
  const socios = useQuery({ queryKey: ["socios"], queryFn: listarSocios, enabled: ativo });
  const ler = useServerFn(listarAcordos);
  const dados = useQuery({ queryKey: ["acordos", pagina], queryFn: () => ler({ data: { pagina } }), enabled: ativo });
  if (carregando || !session || emps.isLoading || clientes.isLoading || cobs.isLoading || amort.isLoading || dados.isLoading) return <Carregando />;
  const disponiveis = (emps.data ?? []).filter(x => x.status === "ativo" && !x.renegociado_em);
  const escolhidos = disponiveis.filter(x => selecionados.includes(x.id));
  const e = escolhidos.find(x => x.id === selecionados[0]);
  const origens = escolhidos.map(x => ({ emprestimo: x.id, principalEsperado: saldoDevedor(x, amort.data ?? []), jurosEsperados: Math.round((cobs.data ?? []).filter(c => c.emprestimo_id === x.id && !c.data_pagamento && c.status !== "pago").reduce((s,c) => s + Math.max(0, valorComAtraso(c, x.juros_diario, hojeISO(), x.juros_atraso_cada_dias)-Number(c.valor_pago ?? 0)),0)*100)/100 }));
  const totais = somarOrigens(origens);
  const nome = (id: string) => clientes.data?.find(c => c.id === id)?.nome ?? "Cliente";
  return <AppShell titulo="Acordos" subtitulo="Renegociação com parcelas decrescentes">
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="text-sm font-bold">Novo acordo</h2>
      <p className="text-xs text-muted-foreground">Simule sem alterar a dívida. Somente a confirmação substitui as cobranças em aberto, sem apagar o que já foi recebido.</p>
      <label className="block text-xs font-medium">Empréstimo a renegociar
        <select className={`${campo} mt-1`} value={e?.id ?? ""} onChange={ev => setSelecionados(ev.target.value ? [ev.target.value] : [])}>
          <option value="">Selecione um empréstimo</option>
          {disponiveis.map(x => <option key={x.id} value={x.id}>{nome(x.cliente_id)} · {brl(x.valor_principal)} · {dataBR(x.data_emprestimo)} · #{x.id.slice(0,6)}</option>)}
        </select>
      </label>
      {e && <fieldset className="rounded-lg border border-border p-3 space-y-2">
        <legend className="px-1 text-xs font-semibold">Empréstimos do mesmo cliente para juntar no acordo</legend>
        <p className="text-xs text-muted-foreground">Marque quais contratos entram. Só os selecionados terão as cobranças abertas substituídas. Máximo de 20 contratos.</p>
        {disponiveis.filter(x => x.cliente_id === e.cliente_id).map(x => <label key={x.id} className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={selecionados.includes(x.id)} disabled={x.id === e.id || (!selecionados.includes(x.id) && escolhidos.length >= 20)} onChange={ev => setSelecionados(prev => ev.target.checked ? [...prev,x.id] : prev.filter(id => id !== x.id))}/>
          <span>Contrato #{x.id.slice(0,6)} · {dataBR(x.data_emprestimo)} · principal restante {brl(saldoDevedor(x, amort.data ?? []))}</span>
        </label>)}
      </fieldset>}
      {e && <Simulacao key={escolhidos.map(x=>x.id).sort().join(",")} e={e} emprestimos={escolhidos} origens={origens} principal={totais.principal} juros={totais.juros} socios={socios.data ?? []} cobs={(cobs.data ?? []).filter(c => selecionados.includes(c.emprestimo_id))} onSalvo={() => setSelecionados([])} />}
    </section>
    <section className="space-y-3">
      <h2 className="text-sm font-bold">Acordos registrados</h2>
      {(dados.data?.total ?? 0)>8 && <div className="flex items-center justify-between text-xs"><button disabled={pagina===1} onClick={()=>void navigate({search:prev=>({...prev,pagina:pagina-1})})} className="rounded-lg border border-border p-2 disabled:opacity-40">Página anterior</button><span>Página {pagina} · {dados.data?.total} acordos</span><button disabled={pagina*8>=(dados.data?.total ?? 0)} onClick={()=>void navigate({search:prev=>({...prev,pagina:pagina+1})})} className="rounded-lg border border-border p-2 disabled:opacity-40">Próxima página</button></div>}
      {dados.error && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os acordos. <button onClick={() => void dados.refetch()} className="underline">Tentar novamente</button></p>}
      {dados.data?.acordos.length === 0 && <p className="text-xs text-muted-foreground">Nenhum acordo registrado. Uma simulação não cria cobranças.</p>}
      {(dados.data?.acordos ?? []).map(a => {
        const origem = emps.data?.find(x => x.id === a.emprestimo_id);
        const vinculos = (dados.data?.vinculos ?? []).filter(x => x.acordo_id === a.id);
        const origemIds = vinculos.length ? vinculos.map(x => x.emprestimo_id) : [a.emprestimo_id];
        const ps = (dados.data?.parcelas ?? []).filter(p => p.acordo_id === a.id);
        const principalPago = ps.reduce((s,p) => s + resumoParcela(p).principalPago, 0);
        const recebido = ps.reduce((s,p) => s + Number(p.valor_pago), 0);
        const proxima = ps.find(p => !resumoParcela(p).quitada);
        return <article key={a.id} className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex justify-between gap-2"><h3 className="text-sm font-semibold">{origem ? nome(origem.cliente_id) : "Cliente"} · {a.quantidade} parcelas</h3><span className="text-xs font-medium text-primary">{a.status === "quitado" ? "Quitado" : "Em andamento"}</span></div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <p>Montante negociado<br/><b>{brl(Number(a.montante))}</b></p><p>Taxa sobre saldo<br/><b>{a.taxa_mensal}% ao mês</b></p>
            <p>Principal restante no acordo<br/><b>{brl(Number(a.montante)-principalPago)}</b></p><p>Total recebido<br/><b className="text-success">{brl(recebido)}</b></p>
          </div>
          <p className="text-xs text-muted-foreground">Origem: {brl(Number(a.principal_origem))} de principal + {brl(Number(a.juros_abertos_origem))} de cobranças abertas. {a.motivo}</p>
          <p className="text-xs font-medium">{origemIds.length} contrato(s) reunido(s): {origemIds.map(id => `#${id.slice(0,6)}`).join(" · ")}</p>
          {vinculos.map(x => <p key={x.emprestimo_id} className="text-xs text-muted-foreground">Contrato #{x.emprestimo_id.slice(0,6)}: {brl(Number(x.principal))} de principal + {brl(Number(x.juros_abertos))} em aberto.</p>)}
          <p className="text-[11px] text-muted-foreground">Contratos originais e recebimentos anteriores preservados. As cobranças substituídas não voltam a ser geradas.</p>
          <details><summary className="cursor-pointer text-xs font-semibold">Histórico das cobranças anteriores</summary><p className="mt-2 text-[11px] text-muted-foreground">Últimas 500 cobranças de origem desta página. Recebimentos anteriores não entram como pagamento do novo acordo.</p><div className="mt-2 space-y-2">{(dados.data?.origens ?? []).filter(c => origemIds.includes(c.emprestimo_id)).map(c => <p key={c.id} className="rounded-lg bg-muted p-2 text-xs">Contrato #{c.emprestimo_id.slice(0,6)} · {dataBR(c.data_vencimento)} · previsto {brl(Number(c.valor_previsto))} · recebido {brl(Number(c.valor_pago ?? 0))} · {c.substituida_acordo_id ? "Substituída pelo acordo" : c.data_pagamento ? "Paga antes do acordo" : "Histórico"}</p>)}</div></details>
          <details><summary className="cursor-pointer text-xs font-semibold">Ver parcelas e recebimentos</summary>
            <p className="mt-2 text-[11px] text-muted-foreground">Histórico mostra os 500 recebimentos mais recentes dos acordos desta página; os totais incluem todos.</p>
            <div className="mt-3 space-y-2">{ps.map(p => {
              const r = resumoParcela(p);
              return <div key={p.id} className="rounded-lg border border-border p-3 text-xs space-y-1">
                <div className="flex justify-between gap-2"><b>Parcela {p.numero} · {dataBR(p.vencimento)}</b><span className={r.quitada ? "text-success" : p.vencimento < hojeISO() ? "text-destructive" : "text-muted-foreground"}>{r.quitada ? "Paga" : p.vencimento < hojeISO() ? "Em atraso" : "Em aberto"}</span></div>
                <p>Principal {brl(Number(p.amortizacao))} + juros {brl(Number(p.juros))} = <b>{brl(r.total)}</b></p>
                <p>Recebido: {brl(Number(p.valor_pago))} · falta: <b>{brl(r.restante)}</b></p>
                {divisaoParcelaAcordo(Number(a.montante),p,vinculos).map(o=><p key={o.emprestimo_id} className="rounded-lg bg-muted p-2">{socios.data?.find(s=>s.id===o.socio_id)?.nome ?? "Sócio"} · {o.taxa_socio}% ao mês: previsto capital {brl(o.capitalPrevisto)} + juros {brl(o.jurosPrevistos)}. Disponível para repasse manual: {brl(o.repasse)} (capital {brl(o.capitalRecebido)} + juros {brl(o.jurosRecebidos)}). Capital restante: {brl(o.saldoRestante)}.</p>)}
                {(dados.data?.recebimentos ?? []).filter(x => x.parcela_id === p.id).map(x => <p key={x.id} className="text-muted-foreground">{dataBR(x.data_pagamento)} · recebido {brl(Number(x.valor))}</p>)}
                {!r.quitada && <button disabled={proxima?.id !== p.id} className="mt-1 rounded-lg bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-40" onClick={() => setRecebendo(p)}>{proxima?.id === p.id ? "Registrar recebimento" : "Conclua a parcela anterior"}</button>}
              </div>;
            })}</div>
          </details>
        </article>;
      })}
    </section>
    {recebendo && <Receber p={recebendo} onFechar={() => setRecebendo(null)} />}
  </AppShell>;
}

function Simulacao({e, emprestimos, origens, principal, juros, cobs, socios, onSalvo}: {e: Emprestimo; emprestimos: Emprestimo[]; origens: {emprestimo: string; principalEsperado: number; jurosEsperados: number}[]; principal: number; juros: number; cobs: Cobranca[]; socios: {id:string;nome:string}[]; onSalvo: () => void}) {
  const abertos = cobs.filter(c => !c.data_pagamento && c.status !== "pago");
  const parceiros = emprestimos.filter(x => !!x.socio_id);
  const [taxasSocio, setTaxasSocio] = useState<Record<string,string>>({});
  const [montante, setMontante] = useState(String(principal).replace(".",","));
  const [taxa, setTaxa] = useState(String(e.taxa_juros_mensal).replace(".",","));
  const [quantidade, setQuantidade] = useState(6);
  const [primeiro, setPrimeiro] = useState(vencimentoDoMes(somaMeses(mesRef(hojeISO()),1),e.dia_vencimento));
  const [motivo, setMotivo] = useState("");
  const [conferido, setConferido] = useState(false);
  const [chave, setChave] = useState<string | null>(null);
  const qc = useQueryClient(), criar = useServerFn(criarAcordo);
  const salvar = useMutation({mutationFn: criar, onSuccess: async () => { await qc.invalidateQueries(); toast.success("Acordo registrado. As cobranças anteriores foram substituídas."); onSalvo(); }, onError: err => toast.error(err instanceof Error ? err.message : "Não foi possível confirmar.")});
  const input = {montante:numero(montante),taxa:numero(taxa),quantidade,primeiro};
  const valido = simulacaoSchema.safeParse(input);
  const linhas = valido.success ? simularAcordo(input) : [];
  const totalJuros = Math.round(linhas.reduce((s,p)=>s+p.juros,0)*100)/100;
  const atualizar = () => { setConferido(false); setChave(null); };
  const negociadas = origens.map(o => {
    const emp = emprestimos.find(x => x.id === o.emprestimo);
    return emp?.socio_id ? {...o, socioEsperado:emp.socio_id, taxaSocio:numero(taxasSocio[o.emprestimo] ?? "")} : o;
  });
  const taxaInvalida = parceiros.some(x => !taxasSocio[x.id]?.trim() || !Number.isFinite(numero(taxasSocio[x.id] ?? "")) || numero(taxasSocio[x.id] ?? "")<0 || numero(taxasSocio[x.id] ?? "")>input.taxa);
  const capitais = capitaisDoAcordo(Number.isFinite(input.montante) ? Math.max(0,input.montante) : 0, negociadas).map(o => ({emprestimo_id:o.emprestimo,socio_id:o.socioEsperado ?? null,taxa_socio:o.taxaSocio ?? null,capital_socio:o.socioEsperado ? o.capital : null}));
  const nomeSocio = (id:string|null) => socios.find(s=>s.id===id)?.nome ?? "Sócio";
  const fora = input.montante > Math.round((principal+juros)*100)/100;
  return <div className="space-y-3">
    <div className="rounded-lg bg-muted p-3 text-xs space-y-1">
      <p>{origens.length} contrato(s) selecionado(s)</p>
      {origens.map(o => <p key={o.emprestimo}>Contrato #{o.emprestimo.slice(0,6)}: {brl(o.principalEsperado)} principal + {brl(o.jurosEsperados)} em aberto</p>)}
      <p>Principal restante: <b>{brl(principal)}</b></p><p>Cobranças em aberto, descontando recebidos: <b>{brl(juros)}</b> ({abertos.length})</p>
      <p>Referência para negociação: <b>{brl(principal+juros)}</b>. Nenhum juros atrasado é incorporado automaticamente.</p>
    </div>
    {parceiros.length>0 && <fieldset className="rounded-lg border border-border p-3 space-y-3"><legend className="px-1 text-xs font-semibold">Juros dos sócios no novo acordo</legend>
      <p className="text-xs text-muted-foreground">Você define a nova taxa sobre o capital restante de cada sócio. Não é porcentagem dos juros da cliente e não altera o contrato original.</p>
      {parceiros.map(x=><label key={x.id} className="block text-xs font-medium">Taxa mensal de {nomeSocio(x.socio_id ?? null)} — contrato #{x.id.slice(0,6)} (%)<input className={`${campo} mt-1`} inputMode="decimal" value={taxasSocio[x.id] ?? ""} onChange={ev=>{setTaxasSocio(prev=>({...prev,[x.id]:ev.target.value}));atualizar();}}/></label>)}
      <p className="text-xs text-muted-foreground">Informe de 0% até a taxa do acordo. Juros só ficam disponíveis após receber todos os juros da parcela. O repasse é manual.</p>
      {taxaInvalida && <p role="alert" className="text-xs text-destructive">Preencha e confira a taxa de cada sócio.</p>}
      {capitais.filter(o=>o.socio_id).map(o=><p key={o.emprestimo_id} className="text-xs">{nomeSocio(o.socio_id)}: capital no acordo <b>{brl(o.capital_socio ?? 0)}</b>. Desconto no principal é dividido proporcionalmente; juros anteriores incluídos não viram capital do sócio.</p>)}
    </fieldset>}
    <div className="grid grid-cols-2 gap-3">
      <label className="block text-xs font-medium">Montante negociado (R$)<input className={`${campo} mt-1`} inputMode="decimal" value={montante} onChange={ev=>{setMontante(ev.target.value);atualizar();}}/></label>
      <label className="block text-xs font-medium">Juros mensais (%)<input className={`${campo} mt-1`} inputMode="decimal" value={taxa} onChange={ev=>{setTaxa(ev.target.value);atualizar();}}/></label>
      <label className="block text-xs font-medium">Número de parcelas<select className={`${campo} mt-1`} value={quantidade} onChange={ev=>{setQuantidade(Number(ev.target.value));atualizar();}}>{[6,8,10,12].map(n=><option key={n} value={n}>{n} meses</option>)}</select></label>
      <label className="block text-xs font-medium">Primeiro vencimento<input type="date" min={hojeISO()} className={`${campo} mt-1`} value={primeiro} onChange={ev=>{setPrimeiro(ev.target.value);atualizar();}}/></label>
    </div>
    <p className="text-xs text-muted-foreground">Composição negociada: {brl(Math.min(principal,Math.max(0,input.montante)))} de principal, {brl(Math.max(0,input.montante-principal))} de juros anteriores incluídos. Valor dispensado na negociação: {brl(Math.max(0,principal+juros-input.montante))}.</p>
    {fora && <p role="alert" className="text-xs text-destructive">O montante não pode superar a referência da dívida. Valores já recebidos não podem entrar de novo.</p>}
    {linhas.length > 0 && <>
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs"><p>Primeira parcela<br/><b>{brl(linhas[0]?.total ?? 0)}</b></p><p>Última parcela<br/><b>{brl(linhas.at(-1)?.total ?? 0)}</b></p><p>Juros do novo acordo<br/><b>{brl(totalJuros)}</b></p><p>Total previsto<br/><b>{brl(input.montante+totalJuros)}</b></p></div>
      <div className="overflow-x-auto"><table className="w-full text-xs"><caption className="pb-2 text-left font-semibold">Simulação mensal — pagamentos integrais nas datas previstas</caption><thead><tr className="border-b border-border text-left"><th className="py-2">Parcela</th><th>Principal</th><th>Juros</th><th>Total</th><th>Saldo após</th></tr></thead><tbody>{linhas.map(p=><tr key={p.numero} className="border-b border-border"><td className="py-2 pr-2 whitespace-nowrap">{p.numero} · {dataBR(p.vencimento)}</td><td className="pr-2 whitespace-nowrap">{brl(p.amortizacao)}</td><td className="pr-2 whitespace-nowrap">{brl(p.juros)}</td><td className="pr-2 whitespace-nowrap font-semibold">{brl(p.total)}</td><td className="whitespace-nowrap">{brl(p.saldoFinal)}</td></tr>)}</tbody></table></div>
    </>}
    {parceiros.length>0 && !taxaInvalida && linhas.length>0 && <details open><summary className="cursor-pointer text-xs font-semibold">Capital e juros dos sócios por parcela</summary><div className="mt-2 space-y-2">{linhas.map(p=>{
      const partes = divisaoParcelaAcordo(input.montante,{saldo_inicial:p.saldoInicial,amortizacao:p.amortizacao,juros:p.juros,valor_pago:p.total},capitais);
      return <div key={p.numero} className="rounded-lg bg-muted p-3 text-xs space-y-1"><b>Parcela {p.numero} · cliente paga {brl(p.total)}</b>{partes.map(o=><p key={o.emprestimo_id}>{nomeSocio(o.socio_id)}: capital {brl(o.capitalPrevisto)} + juros {brl(o.jurosPrevistos)} = {brl(o.repasse)} · saldo após {brl(o.saldoRestante)}</p>)}<p>Sua parte: {brl(p.total-partes.reduce((s,o)=>s+o.repasse,0))} (inclui devolução do seu capital).</p></div>;
    })}</div></details>}
    <label className="block text-xs font-medium">Condições e motivo da renegociação<textarea className={`${campo} mt-1`} value={motivo} onChange={ev=>{setMotivo(ev.target.value);atualizar();}} placeholder="Descreva o valor negociado e o que foi incluído ou dispensado."/></label>
    <p className="text-xs text-muted-foreground">A confirmação substitui as cobranças abertas de todos os contratos selecionados e para a cobrança mensal antiga. Os contratos e os recebimentos anteriores permanecem no histórico. Não há novo dinheiro emprestado.</p>
    <label className="flex gap-2 text-xs"><input type="checkbox" checked={conferido} onChange={ev=>setConferido(ev.target.checked)}/><span>Conferi o montante, as taxas, o capital dos sócios, as parcelas e autorizei substituir as cobranças abertas.</span></label>
    <button className="w-full rounded-lg bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-40" disabled={!conferido || !valido.success || fora || motivo.trim().length<3 || taxaInvalida || primeiro<hojeISO() || salvar.isPending} onClick={()=>{
      const id = chave ?? crypto.randomUUID(); setChave(id);
      const d = criarAcordoAgrupadoSchema.safeParse({...input,origens:negociadas,motivo,chave:id,conferido:true});
      if (!d.success) {toast.error("Confira os dados da simulação.");return;} salvar.mutate({data:d.data});
    }}>{salvar.isPending ? "Confirmando…" : "Confirmar acordo e substituir cobranças"}</button>
  </div>;
}

function Receber({p,onFechar}: {p:Parcela; onFechar:()=>void}) {
  const r = resumoParcela(p);
  const [valor,setValor] = useState(String(r.restante).replace(".",","));
  const [data,setData] = useState(hojeISO());
  const [chave,setChave] = useState<string | null>(null);
  const qc=useQueryClient(), fn=useServerFn(receberParcelaAcordo);
  const salvar=useMutation({mutationFn:fn,onSuccess:async()=>{await qc.invalidateQueries();toast.success("Recebimento registrado.");onFechar();},onError:err=>toast.error(err instanceof Error ? err.message : "Não foi possível registrar.")});
  return <Modal titulo={`Receber parcela ${p.numero}`} onFechar={()=>{if(!salvar.isPending)onFechar();}}>
    <p className="text-xs">Falta {brl(r.restante)}. Se receber menos, a parcela continua em aberto. Juros são abatidos primeiro.</p>
    <label className="block text-xs">Valor recebido (R$)<input className={`${campo} mt-1`} inputMode="decimal" value={valor} onChange={ev=>{setValor(ev.target.value);setChave(null);}}/></label>
    <label className="block text-xs">Data do recebimento<input type="date" max={hojeISO()} className={`${campo} mt-1`} value={data} onChange={ev=>{setData(ev.target.value);setChave(null);}}/></label>
    <button className="w-full rounded-lg bg-primary py-3 text-xs font-semibold text-primary-foreground disabled:opacity-40" disabled={salvar.isPending || !(numero(valor)>0) || numero(valor)>r.restante || !data || data>hojeISO()} onClick={()=>{const id=chave??crypto.randomUUID();setChave(id);salvar.mutate({data:{parcela:p.id,valor:numero(valor),data,chave:id}});}}>{salvar.isPending ? "Salvando…" : "Confirmar recebimento"}</button>
  </Modal>;
}