import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, ExternalLink, FileText, Loader2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { divergencias, lerDocumento, type DadosDocumento } from "@/lib/documentoIdentidade";
import { cpfValido, rgValido, telefoneValido, validarCliente, type DadosCliente } from "@/lib/formalizacao";
import {
  enviarAnexo,
  enviarAssinadoCliente,
  gerarPromissoria,
  obterFormalizacaoPublica,
  salvarProgresso,
} from "@/lib/formalizacao.functions";
import { rotuloBaseJuros, textoBaseJuros } from "@/lib/baseJuros";
import { brl, dataBR } from "@/lib/finance";
import { supabase } from "@/integrations/supabase/client";
import { Convite } from "@/components/Convite";

export const Route = createFileRoute("/f/$token")({
  head: () => ({
    meta: [
      { title: "Formalização do empréstimo — Meu Controle de Empréstimos" },
      { name: "description", content: "Preencha seus dados e assine sua promissória pelo GOV.BR." },
      { property: "og:title", content: "Formalização do empréstimo" },
      { property: "og:description", content: "Preencha seus dados e assine sua promissória pelo GOV.BR." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PaginaCliente,
});

type Dados = Awaited<ReturnType<typeof obterFormalizacaoPublica>>;
const vazio: DadosCliente = { nome: "", cpf: "", rg: "", nascimento: "", telefone: "", email: "", endereco: "", cep: "" };
const CAMPOS: { k: keyof DadosCliente; rotulo: string; tipo?: string; modo?: "numeric" | "tel" | "email" }[] = [
  { k: "nome", rotulo: "Nome completo" },
  { k: "cpf", rotulo: "CPF", modo: "numeric" },
  { k: "rg", rotulo: "RG" },
  { k: "nascimento", rotulo: "Data de nascimento", tipo: "date" },
  { k: "telefone", rotulo: "Telefone com DDD", modo: "tel" },
  { k: "email", rotulo: "E-mail", modo: "email" },
  { k: "endereco", rotulo: "Endereço completo (rua, nº, bairro, cidade/UF)" },
  { k: "cep", rotulo: "CEP", modo: "numeric" },
];

function Cartao({ children }: { children: React.ReactNode }) {
  return <section className="rounded-xl border border-border bg-card p-4">{children}</section>;
}

function PaginaCliente() {
  const { token } = Route.useParams();
  const obter = useServerFn(obterFormalizacaoPublica);
  const salvar = useServerFn(salvarProgresso);
  const gerar = useServerFn(gerarPromissoria);
  const anexar = useServerFn(enviarAnexo);
  const enviarAssinado = useServerFn(enviarAssinadoCliente);

  const [d, setD] = useState<Dados | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [cliente, setCliente] = useState<DadosCliente>(vazio);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aceite, setAceite] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);
  const [doc, setDoc] = useState<DadosDocumento | null>(null);
  const [lendo, setLendo] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [liberado, setLiberado] = useState(false);
  useEffect(() => {
    if (sessionStorage.getItem(`acesso:${token}`)) return setLiberado(true);
    supabase.auth.getSession().then(({ data }) => data.session && setLiberado(true));
  }, [token]);
  const continuarComCodigo = () => {
    sessionStorage.setItem(`acesso:${token}`, "1");
    setLiberado(true);
  };
  const criarConta = () => {
    sessionStorage.setItem(`acesso:${token}`, "1");
    sessionStorage.setItem("retorno", `/f/${token}`);
    window.location.assign("/auth?modo=criar");
  };

  const carregar = () =>
    obter({ data: { token } })
      .then((r) => {
        setD(r);
        setCliente({ ...vazio, ...r.cliente });
      })
      .catch((e: Error) => setErroCarga(e.message));
  useEffect(() => {
    if (liberado) carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, liberado]);

  const editar = (k: keyof DadosCliente, v: string) => {
    const novo = { ...cliente, [k]: v };
    setCliente(novo);
    if (d?.pdfUrl) setD({ ...d, pdfUrl: null, status: "AGUARDANDO_PREENCHIMENTO" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      salvar({ data: { token, cliente: novo } })
        .then(() => setSalvoEm(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })))
        .catch(() => setSalvoEm(null));
    }, 800);
  };

  const acao = async (nome: string, fn: () => Promise<void>) => {
    setOcupado(nome);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ tipo: "erro", texto: (e as Error).message });
    } finally {
      setOcupado(null);
    }
  };

  if (!liberado) return <Convite onCodigo={continuarComCodigo} onConta={criarConta} />;
  if (erroCarga)
    return (
      <Tela titulo="Link indisponível" texto={erroCarga} />
    );
  if (!d)
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (d.status === "EXPIRADO") return <Tela titulo="Link expirado" texto="O prazo deste link terminou. Peça um novo link ao credor." />;
  if (d.status === "CANCELADO") return <Tela titulo="Formalização cancelada" texto="Esta proposta foi cancelada pelo credor." />;
  if (d.status === "REJEITADO") return <Tela titulo="Formalização não aprovada" texto="O credor não aprovou esta formalização. Entre em contato com ele." />;
  if (d.amortizacao) return <ContratoAtivo credor={d.credor.nome} a={d.amortizacao} />;
  if (!["LINK_GERADO", "AGUARDANDO_PREENCHIMENTO", "AGUARDANDO_ASSINATURA_CLIENTE"].includes(d.status))
    return (
      <Tela
        ok
        titulo="Assinatura recebida!"
        texto="Sua promissória assinada foi enviada. Agora o credor vai conferir e assinar. Você não precisa fazer mais nada."
      />
    );

  const erroForm = validarCliente(cliente);
  const campoInvalido = (k: keyof DadosCliente) =>
    !!cliente[k] && ((k === "cpf" && !cpfValido(cliente.cpf)) || (k === "telefone" && !telefoneValido(cliente.telefone)) || (k === "rg" && !rgValido(cliente.rg)));
  const avisosDoc = doc?.pareceDocumento ? divergencias(doc, cliente) : [];
  const usarDoc = () => {
    if (!doc) return;
    const novo = { ...cliente };
    if (doc.nome) novo.nome = doc.nome.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase());
    if (doc.cpf && doc.cpfValido && !d.cpfFixo) novo.cpf = doc.cpf;
    if (doc.rg && rgValido(doc.rg)) novo.rg = doc.rg;
    if (doc.nascimento) novo.nascimento = doc.nascimento;
    setCliente(novo);
    if (d.pdfUrl) setD({ ...d, pdfUrl: null, status: "AGUARDANDO_PREENCHIMENTO" });
    salvar({ data: { token, cliente: novo } }).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-background pb-16 font-sans text-foreground">
      <header className="border-b border-border bg-card px-4 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Formalização de empréstimo</p>
        <h1 className="text-lg font-bold tracking-tight">Proposta de {d.credor.nome}</h1>
        <p className="text-xs text-muted-foreground">Link válido até {new Date(d.expiraEm).toLocaleDateString("pt-BR")}</p>
      </header>
      <main className="mx-auto max-w-lg space-y-4 p-4">
        <Cartao>
          <h2 className="mb-3 text-sm font-bold">Condições (definidas pelo credor)</h2>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <Info r="Valor emprestado" v={brl(d.valor)} />
            <Info r="Juros" v={`${d.taxa.toLocaleString("pt-BR")}% ao mês`} />
            <Info r="Juros por mês" v={brl((d.valor * d.taxa) / 100)} />
            <Info r="Pagamento dos juros" v={`Todo dia ${d.diaVencimento}`} />
            <Info r="Data do empréstimo" v={dataBR(d.dataInicio)} />
            <Info r="Vencimento do principal" v={dataBR(d.dataVencimento)} />
            {d.baseJuros && <Info r="Base de cálculo dos juros" v={rotuloBaseJuros[d.baseJuros]} />}
          </dl>
          {d.baseJuros && <p className="mt-3 rounded-lg bg-muted p-2 text-[11px]">{textoBaseJuros(d.baseJuros, d.valor, d.taxa)}</p>}
          {d.condicoes && <p className="mt-3 text-xs text-muted-foreground">{d.condicoes}</p>}
          <p className="mt-3 rounded-lg bg-muted p-2 text-[11px] text-muted-foreground">
            Seus dados serão usados apenas para gerar a nota promissória deste empréstimo e ficam guardados com acesso restrito ao credor.
          </p>
        </Cartao>

        <Cartao>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold">1. Seus dados</h2>
            {salvoEm && <span className="text-[10px] text-muted-foreground">Salvo às {salvoEm}</span>}
          </div>
          <div className="space-y-3">
            {CAMPOS.map((c) => (
              <label key={c.k} className="block">
                <span className="text-[11px] font-semibold text-muted-foreground">{c.rotulo}</span>
                <input
                  type={c.tipo ?? "text"}
                  inputMode={c.modo}
                  value={cliente[c.k]}
                  disabled={c.k === "cpf" && d.cpfFixo}
                  onChange={(e) => editar(c.k, e.target.value)}
                  className={`mt-1 h-11 w-full rounded-lg border bg-background px-3 text-sm ${campoInvalido(c.k) ? "border-destructive" : "border-border"}`}
                />
                {c.k === "cpf" && d.cpfFixo && <span className="mt-1 block text-[10px] text-muted-foreground">CPF já identificado pelo credor para vincular este contrato à sua ficha.</span>}
                {c.k === "cpf" && d.clienteVinculado && !d.cpfFixo && <span className="mt-1 block text-[10px] text-muted-foreground">Informe seu CPF para completar a ficha já identificada pelo credor.</span>}
                {campoInvalido(c.k) && <span className="mt-1 block text-[10px] text-destructive">{c.k === "cpf" ? "CPF inválido — confira os números." : c.k === "rg" ? "RG inválido — confira os números." : "Telefone inválido."}</span>}
              </label>
            ))}
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
              <Upload className="size-4" />
              {ocupado === "anexo" ? (lendo ?? "Enviando…") : `Anexar foto do documento (RG/CNH)${d.anexos ? ` · ${d.anexos} enviado(s)` : " — opcional, ajuda a preencher"}`}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const arq = e.target.files?.[0];
                  e.target.value = "";
                  if (!arq) return;
                  acao("anexo", async () => {
                    let lido: DadosDocumento | null = null;
                    let erroLeitura = "";
                    try {
                      lido = await lerDocumento(arq, setLendo);
                    } catch (err) {
                      console.error(err);
                      erroLeitura = err instanceof Error ? err.message : String(err);
                      lido = null;
                    } finally {
                      setLendo(null);
                    }
                    setDoc(lido);
                    const fd = new FormData();
                    fd.append("token", token);
                    fd.append("arquivo", arq);
                    const r = await anexar({ data: fd });
                    setD({ ...d, anexos: r.total });
                    setMsg(
                      lido?.pareceDocumento
                        ? { tipo: "ok", texto: "Documento anexado." }
                        : { tipo: "ok", texto: `Documento anexado, mas não conseguimos ler os dados da foto. Preencha os campos manualmente.${erroLeitura ? ` (motivo: ${erroLeitura.slice(0, 120)})` : ""}` },
                    );
                  });
                }}
              />
            </label>
            {doc?.pareceDocumento && (
              <div className="space-y-2 rounded-lg bg-muted p-3 text-[11px]">
                <p className="font-semibold">Lemos do documento:</p>
                <p className="text-muted-foreground">
                  {[doc.nome && `Nome: ${doc.nome}`, doc.cpf && `CPF: ${doc.cpf}${doc.cpfValido ? "" : " (inválido)"}`, doc.rg && `RG: ${doc.rg}`, doc.nascimento && `Nascimento: ${doc.nascimento.split("-").reverse().join("/")}`].filter(Boolean).join(" · ") || "Não conseguimos ler os dados. Preencha manualmente."}
                </p>
                {doc.cpf && doc.cpfValido === false && <p className="text-destructive">O CPF lido parece inválido — pode ser erro de leitura. Digite o CPF correto.</p>}
                {avisosDoc.map((a) => <p key={a} className="text-destructive">Atenção: {a}. Confira se enviou o documento certo.</p>)}
                {(doc.nome || doc.cpf || doc.rg || doc.nascimento) && (
                  <button type="button" onClick={usarDoc} className="h-9 w-full rounded-lg border border-border bg-card font-semibold">Usar esses dados no formulário</button>
                )}
              </div>
            )}
          </div>
        </Cartao>

        <Cartao>
          <h2 className="mb-2 text-sm font-bold">2. Gerar e conferir a promissória</h2>
          {erroForm && <p className="mb-2 text-[11px] text-muted-foreground">Falta: {erroForm}</p>}
          <button
            disabled={!!erroForm || !!ocupado}
            onClick={() =>
              acao("gerar", async () => {
                await salvar({ data: { token, cliente } });
                const r = await gerar({ data: { token } });
                setD({ ...d, pdfUrl: r.pdfUrl, status: "AGUARDANDO_ASSINATURA_CLIENTE" });
              })
            }
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {ocupado === "gerar" ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}
            <span>GERAR MINHA PROMISSÓRIA</span>
          </button>
          {d.pdfUrl && (
            <a href={d.pdfUrl} target="_blank" rel="noreferrer" className="mt-3 flex h-11 items-center justify-center gap-2 rounded-lg border border-border text-sm font-semibold">
              Ver / baixar o PDF completo <ExternalLink className="size-4" />
            </a>
          )}
        </Cartao>

        {d.pdfUrl && (
          <Cartao>
            <h2 className="mb-2 text-sm font-bold">3. Assinar pelo GOV.BR</h2>
            <ol className="mb-3 list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
              <li>Baixe o PDF acima e confira tudo.</li>
              <li>
                Abra o{" "}
                <a className="font-semibold text-primary underline" href="https://assinador.iti.br" target="_blank" rel="noreferrer">
                  Assinador GOV.BR
                </a>{" "}
                e entre com sua conta gov.br (nível prata ou ouro).
              </li>
              <li>Envie o PDF, posicione a assinatura no campo "Emitente (devedor)" e assine.</li>
              <li>Baixe o arquivo assinado e envie abaixo.</li>
            </ol>
            <label className="mb-3 flex items-start gap-2 text-xs">
              <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} className="mt-0.5" />
              Li a promissória, confirmo que meus dados estão corretos e aceito as condições.
            </label>
            <label className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-success text-sm font-semibold text-success-foreground ${!aceite || ocupado ? "pointer-events-none opacity-50" : ""}`}>
              {ocupado === "assinado" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              Enviar PDF assinado
              <input
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  const arq = e.target.files?.[0];
                  e.target.value = "";
                  if (!arq) return;
                  acao("assinado", async () => {
                    const fd = new FormData();
                    fd.append("token", token);
                    fd.append("arquivo", arq);
                    fd.append("aceite", "sim");
                    await enviarAssinado({ data: fd });
                    await carregar();
                  });
                }}
              />
            </label>
          </Cartao>
        )}

        {msg && (
          <p className={`rounded-lg p-3 text-xs ${msg.tipo === "erro" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>{msg.texto}</p>
        )}
      </main>
    </div>
  );
}

function Info({ r, v }: { r: string; v: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase text-muted-foreground">{r}</dt>
      <dd className="text-sm font-semibold">{v}</dd>
    </div>
  );
}

function Tela({ titulo, texto, ok }: { titulo: string; texto: string; ok?: boolean }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6 font-sans">
      <div className="max-w-sm rounded-xl border border-border bg-card p-6 text-center">
        {ok && <CheckCircle2 className="mx-auto mb-3 size-10 text-success" />}
        <h1 className="text-base font-bold">{titulo}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{texto}</p>
      </div>
    </div>
  );
}

type InfoAmortizacao = {
  habilitada: boolean;
  base: "valor_original" | "saldo_devedor" | null;
  saldo: number;
  jurosMes: number;
  minimo: number;
  telefoneCredor: string | null;
};

/** Contrato assinado: mostra a disponibilidade atual da amortização, sempre pelo mesmo link. */
function ContratoAtivo({ credor, a }: { credor: string; a: InfoAmortizacao }) {
  const fone = (a.telefoneCredor ?? "").replace(/\D/g, "");
  const msg = `Olá, ${credor}! Quero fazer uma amortização do meu empréstimo. Pelas regras, pago os juros do mês (${brl(a.jurosMes)}) e pelo menos ${brl(a.minimo - a.jurosMes)} de principal (total mínimo ${brl(a.minimo)}).`;
  const link = fone ? `https://wa.me/${fone.length <= 11 ? "55" + fone : fone}?text=${encodeURIComponent(msg)}` : null;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6 font-sans text-foreground">
      <div className="w-full max-w-sm space-y-3 rounded-xl border border-border bg-card p-6">
        <CheckCircle2 className="mx-auto size-10 text-success" />
        <h1 className="text-center text-base font-bold">Contrato ativo com {credor}</h1>
        <p className="text-center text-sm text-muted-foreground">Saldo do principal: <b className="text-foreground">{brl(a.saldo)}</b></p>
        {a.habilitada ? (
          <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
            <p className="font-semibold text-success">Amortização liberada pelo credor</p>
            <p>Você pode pagar uma parte do principal junto com os juros do mês. Regras:</p>
            <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
              <li>Primeiro os juros do mês, por inteiro ({brl(a.jurosMes)}).</li>
              <li>Amortização mínima de 2× os juros ({brl(a.minimo - a.jurosMes)}); total mínimo {brl(a.minimo)}.</li>
              <li>Amortizar não quita o contrato: ele continua até você pagar o restante.</li>
              <li>
                {a.base === "saldo_devedor"
                  ? "Os juros dos próximos meses passam a ser calculados sobre o saldo que sobrar."
                  : "Os juros continuam calculados sobre o valor original do empréstimo, como no contrato."}
              </li>
              <li>Juros já cobrados não mudam.</li>
            </ul>
            {link ? (
              <a href={link} target="_blank" rel="noreferrer" className="mt-1 block rounded-lg bg-primary py-2 text-center text-sm font-semibold text-primary-foreground">
                Quero amortizar
              </a>
            ) : (
              <p className="text-muted-foreground">Fale com o credor para combinar a amortização.</p>
            )}
          </div>
        ) : (
          <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            A amortização não está disponível neste contrato no momento. Se quiser pagar parte do principal, converse com o credor.
          </p>
        )}
      </div>
    </div>
  );
}
