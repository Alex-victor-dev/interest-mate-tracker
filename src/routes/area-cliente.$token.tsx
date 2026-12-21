import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, ChevronDown, FileText, KeyRound, LockKeyhole, MessageCircle, Upload, UserPlus, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/hooks/useAuth";
import { Modal } from "@/components/Modal";
import { minimoAmortizacao, erroComprovante, FORMAS_PAGAMENTO, MAX_COMPROVANTE_BYTES, TIPOS_COMPROVANTE, type FormaPagamento } from "@/lib/areaCliente";
import { areaPorCodigo, areaPorConta, enviarComprovantePorCodigo, enviarComprovantePorConta, vincularContaCliente, type AreaCliente } from "@/lib/areaCliente.functions";
import { rotuloBaseJuros } from "@/lib/baseJuros";
import { brl, dataBR, hojeISO, nomeMes, textoAtraso } from "@/lib/finance";
import { telefoneWhatsApp } from "@/lib/lembretes";
import { ROTULO_INDICACAO } from "@/lib/indicacoes";
import { lerComprovante, temDados, type DadosComprovante } from "@/lib/comprovantePix";

export const Route = createFileRoute("/area-cliente/$token")({
  head: () => ({
    meta: [
      { title: "Área do cliente — Juros em Dia" },
      { name: "description", content: "Acompanhe seus contratos, cobranças, vencimentos e pagamentos com o código enviado pelo credor." },
      { property: "og:title", content: "Área do cliente — Juros em Dia" },
      { property: "og:description", content: "Sua área financeira: contratos, cobranças e pagamentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AreaClientePage,
});

const erroMsg = (e: unknown) => (e instanceof Error ? e.message : "Não foi possível continuar.");

function AreaClientePage() {
  const { token } = Route.useParams();
  const { session, carregando } = useAuth();
  const porCodigo = useServerFn(areaPorCodigo);
  const porConta = useServerFn(areaPorConta);
  const vincular = useServerFn(vincularContaCliente);
  const enviarCodigo = useServerFn(enviarComprovantePorCodigo);
  const enviarConta = useServerFn(enviarComprovantePorConta);
  const [area, setArea] = useState<AreaCliente | null>(null);
  const [etapa, setEtapa] = useState<"verificando" | "landing" | "codigo" | "vincular" | "area">("verificando");
  const [codigoValido, setCodigoValido] = useState("");

  const entrarComCodigo = useCallback(async (codigo: string) => {
    const d = await porCodigo({ data: { token, codigo } });
    sessionStorage.setItem(`area:${token}`, codigo);
    setCodigoValido(codigo);
    setArea(d);
    setEtapa("area");
  }, [porCodigo, token]);

  const vincularECarregar = useCallback(async (codigo: string) => {
    await vincular({ data: { token, codigo } });
    const d = await porConta({ data: { token } });
    if (!d) throw new Error("Não foi possível abrir sua área. Tente novamente.");
    toast.success("Conta vinculada. Nas próximas visitas é só entrar com sua conta.");
    sessionStorage.removeItem(`area:${token}`);
    setCodigoValido("");
    setArea(d);
    setEtapa("area");
  }, [vincular, porConta, token]);

  useEffect(() => {
    if (carregando) return;
    let cancelado = false;
    (async () => {
      try {
        if (session) {
          const d = await porConta({ data: { token } });
          if (cancelado) return;
          if (d) { setArea(d); setEtapa("area"); return; }
          if (sessionStorage.getItem(`criar:${token}`)) { sessionStorage.removeItem(`criar:${token}`); setEtapa("vincular"); return; }
        }
        const salvo = sessionStorage.getItem(`area:${token}`);
        if (salvo) { await entrarComCodigo(salvo); return; }
      } catch {
        sessionStorage.removeItem(`area:${token}`);
      }
      if (!cancelado) setEtapa("landing");
    })();
    return () => { cancelado = true; };
  }, [carregando, session, token, porConta, entrarComCodigo]);

  const irParaConta = (modo: "criar" | "entrar") => {
    sessionStorage.setItem(`criar:${token}`, "1");
    sessionStorage.setItem("retorno", `/area-cliente/${token}`);
    if (session) { setEtapa("vincular"); return; }
    window.location.assign(modo === "criar" ? "/auth?modo=criar" : "/auth");
  };

  if (etapa === "verificando") return <Centro><p className="text-xs text-muted-foreground">Carregando…</p></Centro>;
  if (etapa === "landing")
    return <Landing onCriar={() => irParaConta("criar")} onEntrar={() => irParaConta("entrar")} onCodigo={() => setEtapa("codigo")} />;
  if (etapa === "codigo") return <TelaCodigo modo="codigo" onVoltar={() => setEtapa("landing")} onEnviar={entrarComCodigo} />;
  if (etapa === "vincular") return <TelaCodigo modo="vincular" onVoltar={() => setEtapa("landing")} onEnviar={vincularECarregar} />;
  if (!area) return null;
  const enviar: Enviar = async (d) => {
    const nova = codigoValido ? await enviarCodigo({ data: { ...d, token, codigo: codigoValido } }) : await enviarConta({ data: { ...d, token } });
    setArea(nova);
  };
  return <Area enviar={enviar} area={area} vinculada={!!session && !codigoValido} podeVincular={!!codigoValido} onVincular={() => (session ? vincularECarregar(codigoValido).catch((e) => toast.error(erroMsg(e))) : irParaConta("criar"))} />;
}

function Landing({ onCriar, onEntrar, onCodigo }: { onCriar: () => void; onEntrar: () => void; onCodigo: () => void }) {
  const beneficios = [
    { i: Wallet, t: "Seus empréstimos em um só lugar", d: "Veja todos os contratos que você tem com o seu credor." },
    { i: CalendarClock, t: "Juros, cobranças e vencimentos", d: "Acompanhe o que vence, o que já foi pago e os pagamentos registrados." },
    { i: FileText, t: "Contratos e histórico", d: "Consulte os contratos e o histórico disponíveis na sua área." },
    { i: KeyRound, t: "Entre sem digitar o código", d: "Com uma conta, você volta à sua área sem informar o código a cada visita." },
  ];
  return (
    <div className="min-h-screen bg-gradient-to-b from-primary/10 via-background to-background font-sans text-foreground">
      <div className="mx-auto max-w-md px-5 pb-10 pt-10 md:max-w-2xl">
        <p className="text-sm font-bold tracking-tight text-primary">Juros em Dia</p>
        <h1 className="mt-6 text-3xl font-bold leading-tight tracking-tight md:text-4xl">Bem-vindo à sua área do cliente</h1>
        <p className="mt-3 text-base text-muted-foreground">Acompanhe seus empréstimos e cobranças com clareza, de onde estiver.</p>
        <ul className="mt-7 grid gap-3 md:grid-cols-2">
          {beneficios.map(({ i: I, t, d }) => (
            <li key={t} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><I className="size-4" /></span>
              <div><p className="text-sm font-semibold">{t}</p><p className="mt-0.5 text-xs text-muted-foreground">{d}</p></div>
            </li>
          ))}
        </ul>
        <div className="mt-7 space-y-3 rounded-2xl border border-border bg-card p-5">
          <button onClick={onCriar} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground">
            <UserPlus className="size-4" /> Criar minha conta
          </button>
          <p className="text-center text-[11px] text-muted-foreground">Gratuita e opcional. Depois do cadastro, você informa o código do credor uma única vez.</p>
          <button onClick={onCodigo} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3.5 text-sm font-semibold">
            <KeyRound className="size-4" /> Continuar só com o código, sem cadastro
          </button>
          <button onClick={onEntrar} className="block w-full pt-1 text-center text-xs text-primary">Já tenho conta — entrar</button>
        </div>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
          <LockKeyhole className="size-3" /> Nenhuma informação é exibida antes de o código ser confirmado.
        </p>
      </div>
    </div>
  );
}

function Centro({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-primary/10 to-background p-5 font-sans text-foreground">{children}</div>;
}

function TelaCodigo({ modo, onEnviar, onVoltar }: { modo: "codigo" | "vincular"; onEnviar: (c: string) => Promise<void>; onVoltar: () => void }) {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const vinc = modo === "vincular";
  return (
    <Centro>
      <form
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center"
        onSubmit={async (e) => {
          e.preventDefault();
          setEnviando(true);
          try { await onEnviar(codigo); } catch (er) { toast.error(erroMsg(er)); } finally { setEnviando(false); }
        }}
      >
        <KeyRound className="mx-auto size-8 text-primary" />
        <p className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-primary">{vinc ? "Vincular sua conta" : "Acesso sem cadastro"}</p>
        <h1 className="mt-1 text-xl font-bold tracking-tight">Digite seu código de acesso</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {vinc ? "Informe o código enviado pelo credor para ligar sua conta ao seu cadastro. Isso é feito só uma vez." : "Use o código que o seu credor enviou junto com este link."}
        </p>
        <input
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.toUpperCase())}
          placeholder="Ex.: ABCD2345"
          autoComplete="one-time-code"
          className="mt-5 w-full rounded-lg border border-border bg-background px-3 py-3 text-center font-mono text-lg tracking-[0.3em] outline-none focus:border-primary"
        />
        <button disabled={enviando || codigo.trim().length < 4} className="mt-3 w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {enviando ? "Conferindo…" : vinc ? "Vincular e entrar" : "Entrar"}
        </button>
        {!vinc && <p className="mt-3 text-[11px] text-muted-foreground">Para voltar depois, abra este mesmo link e digite o mesmo código. Guarde a mensagem do credor.</p>}
        <button type="button" onClick={onVoltar} className="mt-4 block w-full text-xs text-primary">Voltar</button>
      </form>
    </Centro>
  );
}

const corSituacao = { pago: "bg-success/10 text-success", atrasado: "bg-destructive/10 text-destructive", pendente: "bg-warning/10 text-warning" } as const;
const rotuloSituacao = { pago: "Paga", atrasado: "Vencida", pendente: "A vencer" } as const;
const rotuloParte: Record<string, string> = { juros_periodo: "Juros do período", desconto: "Desconto", juros: "Juros", principal: "Principal (amortização)", juros_atraso: "Juros por atraso", antecipacao: "Antecipação", credito: "Crédito" };

type Enviar = (d: { cobrancaId?: string; emprestimoId?: string; valorJuros: number; valorAmortizacao: number; data: string; forma: FormaPagamento; arquivo: { nome: string; tipo: string; base64: string }; dadosLidos?: Record<string, string | number> }) => Promise<void>;

function Area({ area, vinculada, podeVincular, onVincular, enviar }: { enviar: Enviar; area: AreaCliente; vinculada: boolean; podeVincular: boolean; onVincular: () => void }) {
  const ativos = area.contratos.filter((c) => c.ativo);
  const quitados = area.contratos.filter((c) => !c.ativo && !c.renegociado);
  const renegociados = area.contratos.filter((c) => c.renegociado);
  const vencidas = ativos.flatMap((c) => c.cobrancas).filter((c) => c.situacao === "atrasado");
  return (
    <div className="min-h-screen bg-background pb-12 font-sans text-foreground">
      <header className="bg-gradient-to-b from-primary/15 to-background px-5 pb-5 pt-8">
        <div className="mx-auto max-w-lg">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Área financeira do cliente</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Olá{area.primeiroNome ? `, ${area.primeiroNome}` : ""}</h1>
          <p className="text-sm text-muted-foreground">Seus contratos com {area.credor.nome}</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Resumo rotulo="Saldo de principal" valor={brl(ativos.reduce((s, c) => s + c.saldo, 0))} />
            <Resumo rotulo="Cobranças vencidas" valor={vencidas.length ? `${vencidas.length} · ${brl(vencidas.reduce((s, c) => s + c.previsto, 0))}` : "Nenhuma"} alerta={vencidas.length > 0} />
          </div>
          {podeVincular && (
            <button onClick={onVincular} className="mt-3 w-full rounded-lg border border-border bg-card py-2 text-xs font-semibold">Vincular esta área à minha conta</button>
          )}
          {vinculada && <p className="mt-3 text-[11px] text-muted-foreground">Você está acessando pela sua conta.</p>}
        </div>
      </header>
      <main className="mx-auto max-w-lg space-y-5 px-4">
        {area.contratos.length === 0 && (
          <p className="rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground">Nenhum contrato registrado ainda.</p>
        )}
        <Indique area={area} />
        {ativos.length > 0 && <Secao titulo={`Contratos ativos (${ativos.length})`}>{ativos.map((c) => <Contrato key={c.id} c={c} credor={area.credor} enviar={enviar} />)}</Secao>}
        {quitados.length > 0 && <Secao titulo={`Contratos quitados (${quitados.length})`}>{quitados.map((c) => <Contrato key={c.id} c={c} credor={area.credor} enviar={enviar} />)}</Secao>}
        {renegociados.length > 0 && <Secao titulo={`Contratos renegociados (${renegociados.length})`}><p className="text-xs text-muted-foreground">As cobranças antigas foram substituídas. Consulte com seu credor as parcelas do acordo.</p>{renegociados.map(c => <Contrato key={c.id} c={c} credor={area.credor} enviar={enviar} />)}</Secao>}
        <p className="px-2 text-center text-[11px] text-muted-foreground">Esta área só mostra o que o credor registrou. Comprovantes enviados ficam aguardando o credor; o pagamento só conta depois que ele confirma o recebimento.</p>
      </main>
    </div>
  );
}

function Resumo({ rotulo, valor, alerta }: { rotulo: string; valor: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="text-[10px] uppercase text-muted-foreground">{rotulo}</p>
      <p className={`text-sm font-bold ${alerta ? "text-destructive" : ""}`}>{valor}</p>
    </div>
  );
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section className="space-y-3"><h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{titulo}</h2>{children}</section>;
}

type C = AreaCliente["contratos"][number];

function Contrato({ c, credor, enviar }: { c: C; credor: AreaCliente["credor"]; enviar: Enviar }) {
  const [aberto, setAberto] = useState(false);
  const [informar, setInformar] = useState<C["cobrancas"][number] | "avulso" | null>(null);
  return (
    <div className="rounded-2xl border border-border bg-card">
      <button onClick={() => setAberto(!aberto)} className="flex w-full items-center gap-3 p-4 text-left">
        <div className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Wallet className="size-5" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{brl(c.valorOriginal)} · {c.taxa}% ao mês</p>
          <p className="text-[11px] text-muted-foreground">Desde {dataBR(c.dataEmprestimo)}{c.renegociado ? " · substituído por acordo" : c.ativo ? ` · vence dia ${c.diaVencimento}` : c.dataQuitacao ? ` · quitado em ${dataBR(c.dataQuitacao)}` : " · quitado"}</p>
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${c.ativo ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}>{c.renegociado ? "Renegociado" : c.ativo ? "Ativo" : "Quitado"}</span>
        <ChevronDown className={`size-4 text-muted-foreground transition ${aberto ? "rotate-180" : ""}`} />
      </button>
      {aberto && (
        <div className="space-y-4 border-t border-border p-4">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <Info r="Valor original" v={brl(c.valorOriginal)} />
            <Info r="Principal amortizado" v={c.amortizado > 0 ? brl(c.amortizado) : "Nenhum"} />
            <Info r={c.renegociado ? "Principal na origem (histórico)" : "Saldo de principal"} v={brl(c.saldo)} destaque />
            <Info r="Juros do próximo período" v={c.ativo ? brl(c.jurosMes) : "—"} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Base dos juros: {c.base ? rotuloBaseJuros[c.base] : "não definida no contrato · calculados sobre o valor original"}.
            {c.jurosDiario > 0 && ` Em atraso: ${textoAtraso(c.jurosDiario, c.jurosAtrasoCadaDias)}.`}
          </p>

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Cobranças de juros</p>
            {c.cobrancas.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma cobrança registrada.</p>}
            <ul className="divide-y divide-border">
              {c.cobrancas.map((cb) => (
                <li key={cb.mes} className="py-2 text-xs">
                  <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium capitalize">{nomeMes(cb.mes)}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Vence {dataBR(cb.vencimento)} · {brl(cb.previsto)}
                      {cb.situacao === "atrasado" && cb.valorAtualizado > cb.previsto && <span className="font-semibold text-destructive"> · hoje {brl(cb.valorAtualizado)}</span>}
                      {cb.desconto > 0 && ` · desconto por antecipação ${brl(cb.desconto)}`}
                      {cb.situacao === "pago" && cb.pago != null && ` · pago ${brl(cb.pago)}${cb.dataPagamento ? ` em ${dataBR(cb.dataPagamento)}` : ""}`}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${corSituacao[cb.situacao]}`}>{rotuloSituacao[cb.situacao]}</span>
                  </div>
                  {c.comprovantes.filter((k) => k.cobrancaId === cb.id).map((k) => (
                    <div key={k.id} className={`mt-1.5 rounded-lg p-2 text-[11px] ${k.status === "aguardando" ? "bg-warning/10" : k.status === "recusado" ? "bg-destructive/10" : "bg-success/10"}`}>
                      <p className="font-semibold">
                        {k.status === "aguardando" ? "Aguardando confirmação do credor" : k.status === "recusado" ? "Comprovante recusado" : "Recebimento confirmado"}
                      </p>
                      <p className="text-muted-foreground">
                        {brl(k.juros + k.amortizacao)} em {dataBR(k.data)} · {k.forma}{k.amortizacao > 0 ? ` · inclui ${brl(k.amortizacao)} de amortização` : ""}
                      </p>
                      {k.status === "recusado" && k.motivo && <p className="text-muted-foreground">Motivo: {k.motivo}</p>}
                      {k.url && <a href={k.url} target="_blank" rel="noreferrer" className="text-primary">Ver comprovante enviado</a>}
                    </div>
                  ))}
                  {c.ativo && cb.jurosRestantes > 0 && !c.comprovantes.some((k) => k.cobrancaId === cb.id && k.status === "aguardando") && (
                    <button onClick={() => setInformar(cb)} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-md active:scale-[0.99]">
                      <Upload className="size-4" /> Enviar comprovante de pagamento
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Histórico de pagamentos detalhado</p>
            {c.pagamentos.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nenhum pagamento detalhado registrado. Os pagamentos de juros aparecem nas cobranças acima.</p>
            ) : (
              <ul className="space-y-2">
                {c.pagamentos.map((p, i) => (
                  <li key={i} className="rounded-lg bg-muted p-2 text-xs">
                    <p className="font-medium">{dataBR(p.data)} · {brl(p.total)}{p.estorno ? " · estorno" : ""}</p>
                    {p.partes.map((x, j) => <p key={j} className="text-[11px] text-muted-foreground">{rotuloParte[x.tipo] ?? x.tipo}: {brl(x.valor)}</p>)}
                    {p.desconto > 0 && <p className="text-[11px] text-muted-foreground">Desconto: {brl(p.desconto)}</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Contrato</p>
            {c.arquivos.length === 0 ? (
              <p className="text-xs text-muted-foreground">O arquivo do contrato ainda não está disponível aqui.</p>
            ) : c.arquivos.map((a, i) => (
              <a key={i} href={a.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 py-1 text-xs text-primary"><FileText className="size-3.5" /> {a.nome} (ver ou baixar)</a>
            ))}
          </div>

          {c.ativo && <Amortizacao c={c} credor={credor} onEnviar={() => setInformar("avulso")} />}
          {c.comprovantes.filter((k) => !k.cobrancaId).map((k) => (
            <div key={k.id} className={`rounded-lg p-2 text-[11px] ${k.status === "aguardando" ? "bg-warning/10" : k.status === "recusado" ? "bg-destructive/10" : "bg-success/10"}`}>
              <p className="font-semibold">Amortização · {k.status === "aguardando" ? "aguardando confirmação do credor" : k.status === "recusado" ? "recusada" : "confirmada"}</p>
              <p className="text-muted-foreground">{brl(k.amortizacao)} em {dataBR(k.data)} · {k.forma}</p>
              {k.status === "recusado" && k.motivo && <p className="text-muted-foreground">Motivo: {k.motivo}</p>}
            </div>
          ))}
        </div>
      )}
      {informar && <InformarPagamento c={c} cb={informar === "avulso" ? null : informar} enviar={enviar} onFechar={() => setInformar(null)} />}
    </div>
  );
}

function Info({ r, v, destaque }: { r: string; v: string; destaque?: boolean }) {
  return <div className="rounded-lg bg-muted p-2"><p className="text-muted-foreground">{r}</p><p className={`font-semibold ${destaque ? "text-primary" : ""}`}>{v}</p></div>;
}

/** Só aparece quando o credor liberou; o botão é um pedido pelo WhatsApp, não um pagamento. */
function Amortizacao({ c, credor, onEnviar }: { c: C; credor: AreaCliente["credor"]; onEnviar: () => void }) {
  if (!c.amortizacaoHabilitada) return null;
  const minimoPrincipal = minimoAmortizacao(c.minimoTipo, c.minimoValor, c.jurosMes);
  const total = Math.round((c.jurosMes + minimoPrincipal) * 100) / 100;
  const fone = telefoneWhatsApp(credor.telefone);
  const msg = `Olá, ${credor.nome}! Quero combinar uma amortização do meu empréstimo de ${brl(c.valorOriginal)}. Pelas regras, pago os juros do período (${brl(c.jurosMes)}) e pelo menos ${brl(minimoPrincipal)} de principal (total mínimo ${brl(total)}).`;
  return (
    <div className="space-y-2 rounded-xl border border-success/30 bg-success/5 p-3 text-xs">
      <p className="font-semibold text-success">Amortização liberada pelo credor</p>
      <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                {c.amortizacaoIndependente ? <li>Pode amortizar a qualquer momento: mínimo de {brl(minimoPrincipal)} do principal. Os juros do mês continuam na cobrança normal.</li> : <li>Primeiro os juros do período e amortização mínima de {brl(minimoPrincipal)}; total mínimo {brl(total)}.</li>}
        <li>Amortizar não quita o contrato.</li>
        <li>{c.base === "saldo_devedor" ? "Os juros dos próximos períodos passam a ser calculados sobre o saldo que sobrar." : "Os juros continuam calculados sobre o valor original, como no contrato."}</li>
        <li>Juros já cobrados não mudam.</li>
      </ul>
      {c.amortizacaoIndependente && !c.comprovantes.some((k) => !k.cobrancaId && k.status === "aguardando") && (
        <button onClick={onEnviar} className="flex w-full items-center justify-center gap-2 rounded-xl bg-success py-3 text-sm font-bold text-success-foreground shadow-md">
          <Upload className="size-4" /> Enviar comprovante de amortização
        </button>
      )}
      {c.amortizacaoIndependente ? null : fone ? (
        <a href={`https://wa.me/${fone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground">
          <MessageCircle className="size-4" /> Pedir amortização pelo WhatsApp
        </a>
      ) : <p className="text-muted-foreground">Fale com o credor para combinar a amortização.</p>}
      <p className="text-[11px] text-muted-foreground">Isto só abre uma conversa com o credor. Não é um pagamento: a amortização só vale depois que ele confirmar o recebimento.</p>
    </div>
  );
}

const lerNumero = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
const campo = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

function paraBase64(f: File) {
  return new Promise<string>((ok, falha) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => falha(new Error("Não foi possível ler o arquivo."));
    r.readAsDataURL(f);
  });
}

/** Só registra um pedido de confirmação; o credor decide se recebeu. */
function InformarPagamento({ c, cb: cbReal, enviar, onFechar }: { c: C; cb: C["cobrancas"][number] | null; enviar: Enviar; onFechar: () => void }) {
  const avulso = !cbReal;
  const cb = cbReal ?? { id: "", jurosRestantes: 0, previsto: c.jurosMes, mes: "" };
  const [juros, setJuros] = useState(String(cb.jurosRestantes).replace(".", ","));
  const [amortizar, setAmortizar] = useState(avulso);
  const [amort, setAmort] = useState(String(minimoAmortizacao(c.minimoTipo, c.minimoValor, cb.previsto)).replace(".", ","));
  const [data, setData] = useState(hojeISO());
  const [forma, setForma] = useState<FormaPagamento>("pix");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [lendo, setLendo] = useState<string | null>(null);
  const [lidos, setLidos] = useState<DadosComprovante | null>(null);
  const escolher = async (f: File | null) => {
    setArquivo(f); setLidos(null);
    if (!f) return;
    setLendo("Lendo o comprovante…");
    try {
      const d = await lerComprovante(f, setLendo);
      setLidos(temDados(d) ? d : null);
      if (d.data && d.data <= hojeISO()) setData(d.data);
      if (d.valor) {
        const j = Math.min(d.valor, cb.jurosRestantes);
        setJuros(String(j).replace(".", ","));
        if (c.amortizacaoHabilitada && d.valor - j > 0.009) { setAmortizar(true); setAmort(String(Math.round((d.valor - j) * 100) / 100).replace(".", ",")); }
      }
      if (d.idTransacao || /pix/i.test(f.name)) setForma("pix");
    } catch { /* leitura é só sugestão */ }
    setLendo(null);
  };
  const vJuros = lerNumero(juros);
  const vAmort = amortizar ? lerNumero(amort) : 0;

  const salvar = async () => {
    const erro = erroComprovante({ jurosRestantes: cb.jurosRestantes, previsto: cb.previsto, valorJuros: vJuros, valorAmortizacao: vAmort, amortizacaoHabilitada: c.amortizacaoHabilitada, minimoAmortizacao: minimoAmortizacao(c.minimoTipo, c.minimoValor, cb.previsto) });
    if (erro) { toast.error(erro); return; }
    if (!arquivo) { toast.error("Anexe o comprovante (imagem ou PDF)."); return; }
    if (!(arquivo.type in TIPOS_COMPROVANTE)) { toast.error("Envie uma imagem (JPG, PNG, WEBP) ou um PDF."); return; }
    if (arquivo.size > MAX_COMPROVANTE_BYTES) { toast.error("O arquivo precisa ter até 5 MB."); return; }
    setEnviando(true);
    try {
      await enviar({ ...(avulso ? { emprestimoId: c.id } : { cobrancaId: cb.id }), valorJuros: vJuros, valorAmortizacao: vAmort, data, forma, arquivo: { nome: arquivo.name, tipo: arquivo.type, base64: await paraBase64(arquivo) }, ...(lidos ? { dadosLidos: Object.fromEntries(Object.entries(lidos).filter(([, v]) => v !== undefined).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 200) : v])) as Record<string, string | number> } : {}) });
      toast.success("Comprovante enviado. Aguardando confirmação do credor.");
      onFechar();
    } catch (e) {
      toast.error(erroMsg(e));
      setEnviando(false);
    }
  };

  return (
    <Modal titulo={avulso ? "Enviar amortização" : `Informar pagamento — ${nomeMes(cb.mes)}`} onFechar={onFechar}>
      {!avulso && <><p className="text-xs text-muted-foreground">Juros desta cobrança: <b>{brl(cb.previsto)}</b>{cb.jurosRestantes < cb.previsto && <> · faltam <b>{brl(cb.jurosRestantes)}</b></>}</p>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Valor pago de juros (R$)</span>
        <input value={juros} onChange={(e) => setJuros(e.target.value)} inputMode="decimal" className={campo} />
      </label></>}
      {c.amortizacaoHabilitada && (
        <div className="space-y-2 rounded-lg border border-border p-2">
          <label className="flex items-center gap-2 text-xs font-medium">
            <input type="checkbox" checked={amortizar} onChange={(e) => setAmortizar(e.target.checked)} /> Também paguei amortização do principal
          </label>
          {amortizar && (
            <>
              <input value={amort} onChange={(e) => setAmort(e.target.value)} inputMode="decimal" className={campo} />
              <p className="text-[11px] text-muted-foreground">Regras: juros do período pagos por inteiro e amortização mínima de {brl(minimoAmortizacao(c.minimoTipo, c.minimoValor, cb.previsto))}. Amortizar não quita o contrato.</p>
            </>
          )}
        </div>
      )}
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Data do pagamento</span>
        <input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} className={campo} />
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Forma de pagamento</span>
        <select value={forma} onChange={(e) => setForma(e.target.value as FormaPagamento)} className={campo}>
          {Object.entries(FORMAS_PAGAMENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Comprovante (imagem ou PDF, até 5 MB)</span>
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => escolher(e.target.files?.[0] ?? null)} className="w-full text-xs" />
      </label>
      {lendo && <p className="text-xs text-muted-foreground">{lendo}</p>}
      {lidos && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-2 text-[11px]">
          <p className="mb-1 font-semibold">Encontramos no comprovante — confira os campos acima:</p>
          {lidos.valor !== undefined && <p>Valor: <b>{brl(lidos.valor)}</b></p>}
          {lidos.data && <p>Data: <b>{dataBR(lidos.data)}</b></p>}
          {lidos.pagador && <p>Quem pagou: <b>{lidos.pagador}</b>{lidos.pagadorBanco && ` · ${lidos.pagadorBanco}`}</p>}
          {lidos.recebedor && <p>Quem recebeu: <b>{lidos.recebedor}</b>{lidos.recebedorBanco && ` · ${lidos.recebedorBanco}`}</p>}
        </div>
      )}
      <p className="text-xs font-semibold">Total informado: {brl(vJuros + vAmort)}</p>
      <button disabled={enviando} onClick={salvar} className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60">
        {enviando ? "Enviando…" : "Enviar comprovante"}
      </button>
      <p className="text-[11px] text-muted-foreground">O envio não marca a cobrança como paga. Ela só muda depois que o credor confirmar o recebimento.</p>
    </Modal>
  );
}

function Indique({ area }: { area: AreaCliente }) {
  const link = typeof window !== "undefined" ? `${window.location.origin}${area.linkIndicacao}` : area.linkIndicacao;
  const texto = `Precisa de um empréstimo? Faça seu pedido por aqui: ${link}`;
  return (
    <section className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
      <h2 className="text-sm font-bold">Indique um amigo e ganhe R$ 10</h2>
      <p className="mt-1 text-xs text-muted-foreground">Quando a pessoa indicada fechar contrato e pagar a primeira cobrança de juros, você recebe R$ 10 por Pix, enviado por {area.credor.nome}.</p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copiado."))} className="flex-1 rounded-lg border border-border bg-card py-2 text-xs font-semibold">Copiar link</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer" className="flex-1 rounded-lg bg-primary py-2 text-center text-xs font-semibold text-primary-foreground">Enviar no WhatsApp</a>
      </div>
      {area.indicacoes.length > 0 && (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card text-xs">
          {area.indicacoes.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 p-2"><span>{i.nome || "Indicado"} · {dataBR(i.data)}</span><span className="font-semibold">{ROTULO_INDICACAO[i.status]}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
