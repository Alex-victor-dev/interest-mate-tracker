import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Copy, ExternalLink, Loader2, MessageCircle, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { useProtegido } from "@/hooks/useAuth";
import { useClientes, useInvalidarTudo } from "@/hooks/useDados";
import { supabase } from "@/integrations/supabase/client";
import { urlDocumento } from "@/lib/db";
import { brl, dataBR, hojeISO, primeiroMes, vencimentoDoMes } from "@/lib/finance";
import {
  cpfValido,
  formatarCpf,
  linkWhatsApp,
  rotuloFormalizacao,
  statusEfetivo,
  type DadosCliente,
  type StatusFormalizacao,
  TIPOS_ANEXO,
  tipoDoAnexo,
  LIMITE_LOCALIZACAO_M,
  localizacaoPrecisa,
  mapaDoEndereco,
  mapaDoPonto,
  situacaoLocalizacao,
  type Localizacao,
} from "@/lib/formalizacao";
import { rotuloBaseJuros, textoBaseJuros, type BaseJuros } from "@/lib/baseJuros";
import { criarFormalizacao, renovarLink } from "@/lib/formalizacao.functions";
import { chavePixValida, rotuloChavePix } from "@/lib/pix";

export const Route = createFileRoute("/formalizacao")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...(search["nova"] === "1" || search["nova"] === true ? { nova: true } : {}),
    ...(typeof search["cliente"] === "string" ? { cliente: search["cliente"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Formalização digital — Meu Controle de Empréstimos" },
      { name: "description", content: "Crie propostas, envie o link ao cliente e aprove os documentos recebidos." },
      { property: "og:title", content: "Formalização digital — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Propostas, links para o cliente e documentos recebidos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FormalizacaoPage,
});

type Aba = "nova" | "pendentes" | "concluidas" | "historico";
const inp = "mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm";
const btn = "flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:opacity-50";
const linkDe = (token: string) => `${window.location.origin}/f/${token}`;
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

const listar = async () => {
  const { data, error } = await supabase
    .from("formalizacoes")
    .select("id, status, expira_em, valor_principal, taxa_juros_mensal, data_inicio, data_vencimento, dia_vencimento, condicoes, base_juros, credor, cliente, anexos, localizacao, pdf_gerado, pdf_cliente_assinado, pdf_final, motivo_rejeicao, emprestimo_id, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
};
type F = Awaited<ReturnType<typeof listar>>[number];

function FormalizacaoPage() {
  const { session, carregando } = useProtegido();
  const params = Route.useSearch();
  const [aba, setAba] = useState<Aba>(params.nova ? "nova" : "pendentes");
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const lista = useQuery({ queryKey: ["formalizacoes"], queryFn: listar, enabled: !!session });
  const clientes = useClientes(!!session);
  const credor = useQuery({
    queryKey: ["credor"],
    enabled: !!session,
    queryFn: async () => (await supabase.from("credor_perfil").select("*").maybeSingle()).data,
  });

  if (carregando || !session || lista.isLoading || clientes.isLoading || credor.isLoading) return <Carregando />;

  const todas = (lista.data ?? []).map((f) => ({ ...f, efetivo: statusEfetivo(f.status as StatusFormalizacao, f.expira_em) }));
  const q = busca.trim().toLowerCase();
  const filtradas = todas
    .filter((f) => {
      if (aba === "pendentes") return !["CONCLUIDO", "REJEITADO", "EXPIRADO", "CANCELADO"].includes(f.efetivo);
      if (aba === "concluidas") return f.efetivo === "CONCLUIDO";
      return true;
    })
    .filter((f) => {
      if (!q) return true;
      const c = f.cliente as Partial<DadosCliente>;
      return (
        (c.nome ?? "").toLowerCase().includes(q) ||
        (!!q.replace(/\D/g, "") && (c.cpf ?? "").includes(q.replace(/\D/g, ""))) ||
        rotuloFormalizacao[f.efetivo].toLowerCase().includes(q)
      );
    });
  const sel = todas.find((f) => f.id === aberta);

  return (
    <AppShell titulo="Formalização" subtitulo="Proposta, link para o cliente e documentos">
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-card p-1 text-[11px] font-semibold">
        {([
          ["nova", "Nova"],
          ["pendentes", `Pendentes (${todas.filter((f) => !["CONCLUIDO", "REJEITADO", "EXPIRADO", "CANCELADO"].includes(f.efetivo)).length})`],
          ["concluidas", "Concluídas"],
          ["historico", "Histórico"],
        ] as const).map(([k, r]) => (
          <button key={k} onClick={() => setAba(k)} className={`rounded-lg py-2 ${aba === k ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {r}
          </button>
        ))}
      </div>

      {aba === "nova" ? (
        <>
          <CredorForm atual={credor.data} />
          {credor.data && <NovaProposta cidade={credor.data.cidade ?? ""} clientes={clientes.data ?? []} clienteInicial={params.cliente ?? ""} onCriada={(t) => setLink(linkDe(t))} />}
        </>
      ) : (
        <>
          <label className="flex items-center gap-2 rounded-lg border border-border bg-card px-3">
            <Search className="size-4 text-muted-foreground" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF ou status" className="h-10 flex-1 bg-transparent text-sm outline-none" />
          </label>
          {filtradas.length === 0 && (
            <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">Nenhuma formalização aqui.</p>
          )}
          <div className="space-y-2">
            {filtradas.map((f) => {
              const c = f.cliente as Partial<DadosCliente>;
              return (
                <button key={f.id} onClick={() => setAberta(f.id)} className="w-full rounded-xl border border-border bg-card p-3 text-left">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{c.nome || "Cliente ainda não preencheu"}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {brl(Number(f.valor_principal))} · criado {dataBR(f.created_at.slice(0, 10))} · link até {dataBR(f.expira_em.slice(0, 10))}
                      </p>
                    </div>
                    <Selo s={f.efetivo} />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {link && <LinkGerado link={link} credor={credor.data?.nome ?? ""} onFechar={() => setLink(null)} />}
      {sel && <Detalhe f={sel} efetivo={sel.efetivo} onFechar={() => setAberta(null)} onLink={(t) => setLink(linkDe(t))} />}
    </AppShell>
  );
}

function Selo({ s }: { s: StatusFormalizacao }) {
  const cor =
    s === "CONCLUIDO" ? "bg-success/10 text-success" :
    ["REJEITADO", "EXPIRADO", "CANCELADO"].includes(s) ? "bg-destructive/10 text-destructive" :
    ["AGUARDANDO_REVISAO_ADMINISTRADOR", "AGUARDANDO_ASSINATURA_CREDOR"].includes(s) ? "bg-primary/10 text-primary" :
    "bg-warning/10 text-warning";
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${cor}`}>{rotuloFormalizacao[s]}</span>;
}

type Credor = { nome: string; cpf: string; rg: string | null; endereco: string | null; cidade: string | null; telefone: string | null; email: string | null; chave_pix: string | null; taxa_padrao: string | number | null; dia_vencimento_padrao: string | number | null } | null | undefined;

function CredorForm({ atual }: { atual: Credor }) {
  const qc = useQueryClient();
  const [editando, setEditando] = useState(!atual);
  const [v, setV] = useState({ nome: atual?.nome ?? "", cpf: atual?.cpf ?? "", rg: atual?.rg ?? "", endereco: atual?.endereco ?? "", cidade: atual?.cidade ?? "", telefone: atual?.telefone ?? "", email: atual?.email ?? "", chave_pix: atual?.chave_pix ?? "", taxa_padrao: atual?.taxa_padrao === null || atual?.taxa_padrao === undefined ? "" : String(atual.taxa_padrao), dia_vencimento_padrao: atual?.dia_vencimento_padrao === null || atual?.dia_vencimento_padrao === undefined ? "" : String(atual.dia_vencimento_padrao) });
  if (!editando && atual)
    return (
      <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3 text-xs">
        <div>
          <p className="text-[10px] uppercase text-muted-foreground">Credor</p>
          <p className="font-semibold">{atual.nome} · CPF {formatarCpf(atual.cpf)}</p>
          {atual.chave_pix && <p className="text-[11px] text-muted-foreground">Pix: {rotuloChavePix(atual.chave_pix)} · juros {atual.taxa_padrao ? `${atual.taxa_padrao}% a.m.` : "não definidos"}</p>}
        </div>
        <button onClick={() => setEditando(true)} className="font-semibold text-primary">Editar</button>
      </div>
    );
  const salvar = async () => {
    if (v.nome.trim().split(/\s+/).length < 2 || !cpfValido(v.cpf)) { toast.error("Informe nome completo e CPF válido."); return; }
    const chave = v.chave_pix.trim();
    if (chave && !chavePixValida(chave)) { toast.error("Chave Pix inválida. Use CPF, CNPJ, e-mail, telefone ou chave aleatória."); return; }
    const taxa = v.taxa_padrao.trim() === "" ? null : num(v.taxa_padrao);
    if (taxa !== null && !(taxa >= 0 && taxa <= 100)) { toast.error("Juros ao mês devem estar entre 0 e 100."); return; }
    const dia = v.dia_vencimento_padrao.trim() === "" ? null : Math.trunc(num(v.dia_vencimento_padrao));
    if (dia !== null && !(dia >= 1 && dia <= 31)) { toast.error("Dia de pagar os juros deve ser de 1 a 31."); return; }
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("credor_perfil").upsert({ user_id: u.user!.id, ...v, cpf: v.cpf.replace(/\D/g, ""), chave_pix: chave || null, taxa_padrao: taxa, dia_vencimento_padrao: dia, updated_at: new Date().toISOString() });
    if (error) { toast.error("Não foi possível salvar."); return; }
    toast.success("Dados de credor salvos.");
    setEditando(false);
    qc.invalidateQueries({ queryKey: ["credor"] });
    qc.invalidateQueries({ queryKey: ["perfil-credor"] });
  };
  return (
    <section className="space-y-2 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-bold">Meus dados de credor</h2>
      <p className="text-[11px] text-muted-foreground">Aparecem na promissória. Preencha uma vez.</p>
      {([["nome", "Nome completo"], ["cpf", "CPF"], ["rg", "RG"], ["endereco", "Endereço completo"], ["cidade", "Cidade/UF (local de emissão)"], ["telefone", "Telefone"], ["email", "E-mail"]] as const).map(([k, r]) => (
        <label key={k} className="block text-[11px] font-semibold text-muted-foreground">
          {r}
          <input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inp} />
        </label>
      ))}
      <label className="block text-[11px] font-semibold text-muted-foreground">
        Chave Pix (para receber os juros)
        <input value={v.chave_pix} onChange={(e) => setV({ ...v, chave_pix: e.target.value })} className={inp} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[11px] font-semibold text-muted-foreground">
          Juros ao mês padrão (%)
          <input inputMode="decimal" value={v.taxa_padrao} onChange={(e) => setV({ ...v, taxa_padrao: e.target.value })} className={inp} />
        </label>
        <label className="block text-[11px] font-semibold text-muted-foreground">
          Dia de pagar os juros
          <input inputMode="numeric" value={v.dia_vencimento_padrao} onChange={(e) => setV({ ...v, dia_vencimento_padrao: e.target.value })} className={inp} />
        </label>
      </div>
      <p className="text-[11px] text-muted-foreground">A chave Pix entra na mensagem de cobrança com o código de pagamento pronto. A taxa e o dia padrão são usados na resposta automática aos pedidos.</p>
      <button onClick={salvar} className={`${btn} bg-primary text-primary-foreground`}>Salvar dados</button>
    </section>
  );
}

function NovaProposta({ cidade, clientes, clienteInicial, onCriada }: { cidade: string; clientes: { id: string; nome: string; cpf: string | null }[]; clienteInicial: string; onCriada: (token: string) => void }) {
  const criar = useServerFn(criarFormalizacao);
  const qc = useQueryClient();
  const [clienteId, setClienteId] = useState(clienteInicial);
  const [v, setV] = useState({ valor: "", taxa: "", dataInicio: hojeISO(), dataVencimento: "", dia: String(Number(hojeISO().slice(8, 10))), condicoes: "", local: cidade, validade: "7" });
  const [base, setBase] = useState<BaseJuros | "">("");
  const [ocupado, setOcupado] = useState(false);
  const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
  const enviar = async () => {
    const valor = num(v.valor), taxa = num(v.taxa);
    if (!(valor > 0) || !(taxa >= 0) || !v.dataVencimento) { toast.error("Preencha valor, taxa e vencimento."); return; }
    if (!base) { toast.error("Escolha a base de cálculo dos juros."); return; }
    setOcupado(true);
    try {
      const r = await criar({
        data: { valor, taxa, dataInicio: v.dataInicio, dataVencimento: v.dataVencimento, diaVencimento: Number(v.dia), condicoes: v.condicoes, local: v.local, validadeDias: Number(v.validade), baseJuros: base, clienteId: clienteId || null },
      });
      qc.invalidateQueries({ queryKey: ["formalizacoes"] });
      onCriada(r.token);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };
  const campo = (k: keyof typeof v, r: string, tipo = "text", modo?: "decimal" | "numeric") => (
    <label className="block text-[11px] font-semibold text-muted-foreground">
      {r}
      <input type={tipo} inputMode={modo} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inp} />
    </label>
  );
  return (
    <section className="space-y-2 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-bold">Nova proposta</h2>
      <label className="block text-[11px] font-semibold text-muted-foreground">
        Cliente já cadastrado (opcional)
        <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} className={inp}>
          <option value="">Novo cliente — ele preencherá os dados pelo link</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}{c.cpf && cpfValido(c.cpf) ? ` · CPF ${formatarCpf(c.cpf)}` : c.cpf ? " · CPF será corrigido no link" : " · CPF será informado no link"}
            </option>
          ))}
        </select>
      </label>
      {clienteId && (
        <p className="rounded-lg bg-muted p-2 text-[11px] text-muted-foreground">
          O novo contrato será ligado a esta mesma ficha. Nenhum cliente duplicado será criado.
          {!cpfValido(clientes.find((c) => c.id === clienteId)?.cpf ?? "") && " O CPF informado no link completará ou corrigirá esta ficha."}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        {campo("valor", "Valor principal (R$)", "text", "decimal")}
        {campo("taxa", "Juros ao mês (%)", "text", "decimal")}
        {campo("dataInicio", "Data do empréstimo", "date")}
        {campo("dataVencimento", "Vencimento do principal", "date")}
        {campo("dia", "Dia de pagar os juros", "text", "numeric")}
        {campo("validade", "Link válido por (dias)", "text", "numeric")}
      </div>
      <p className="text-[11px] text-muted-foreground">Periodicidade dos juros: mensal.</p>
      {v.dataInicio && Number(v.dia) >= 1 && Number(v.dia) <= 31 && (
        <p className="rounded-lg bg-muted p-2 text-[11px]">
          Primeiro vencimento dos juros: <b>{dataBR(vencimentoDoMes(primeiroMes({ data_emprestimo: v.dataInicio, dia_vencimento: Number(v.dia) }), Number(v.dia)))}</b>
        </p>
      )}
      <fieldset className="space-y-1">
        <legend className="text-[11px] font-semibold text-muted-foreground">Base de cálculo dos juros</legend>
        {(["valor_original", "saldo_devedor"] as const).map((b) => (
          <label key={b} className="flex items-center gap-2 text-sm">
            <input type="radio" name="base_juros" checked={base === b} onChange={() => setBase(b)} /> {rotuloBaseJuros[b]}
          </label>
        ))}
        {base && num(v.valor) > 0 && num(v.taxa) >= 0 && (
          <p className="rounded-lg bg-muted p-2 text-[11px]">{textoBaseJuros(base, num(v.valor), num(v.taxa))}</p>
        )}
        <p className="text-[11px] text-muted-foreground">Fica no contrato. Depois do aceite do cliente, mudar exige nova formalização.</p>
      </fieldset>
      {campo("local", "Local de emissão")}
      <label className="block text-[11px] font-semibold text-muted-foreground">
        Condições de pagamento (opcional)
        <textarea value={v.condicoes} onChange={(e) => setV({ ...v, condicoes: e.target.value })} className="mt-1 h-20 w-full rounded-lg border border-border bg-background p-3 text-sm" />
      </label>
      <p className="rounded-lg bg-warning/10 p-2 text-[11px] text-warning">
        O sistema não verifica se a taxa respeita os limites legais. Confira antes de enviar — taxas acima do permitido podem não ser cobráveis.
      </p>
      <button disabled={ocupado} onClick={enviar} className={`${btn} bg-primary text-primary-foreground`}>
        {ocupado && <Loader2 className="size-4 animate-spin" />} GERAR LINK PARA O CLIENTE
      </button>
    </section>
  );
}

function LinkGerado({ link, credor, onFechar }: { link: string; credor: string; onFechar: () => void }) {
  return (
    <Modal titulo="Link pronto para o cliente" onFechar={onFechar}>
      <p className="break-all rounded-lg bg-muted p-2 text-[11px]">{link}</p>
      <p className="text-[11px] text-muted-foreground">Guarde ou envie agora: por segurança, este link não é mostrado de novo (você pode gerar outro depois).</p>
      <button onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copiado."))} className={`${btn} border border-border`}>
        <Copy className="size-4" /> Copiar link
      </button>
      <a href={linkWhatsApp(link, credor)} target="_blank" rel="noreferrer" className={`${btn} bg-success text-success-foreground`}>
        <MessageCircle className="size-4" /> Enviar pelo WhatsApp
      </a>
    </Modal>
  );
}

function Detalhe({ f, efetivo, onFechar, onLink }: { f: F; efetivo: StatusFormalizacao; onFechar: () => void; onLink: (t: string) => void }) {
  const qc = useQueryClient();
  const invalidarTudo = useInvalidarTudo();
  const renovar = useServerFn(renovarLink);
  const [ocupado, setOcupado] = useState(false);
  const c = f.cliente as Partial<DadosCliente>;
  const loc = f.localizacao as Localizacao | null;
  const sit = situacaoLocalizacao(loc?.distancia);
  const eventos = useQuery({
    queryKey: ["eventos", f.id],
    queryFn: async () => (await supabase.from("formalizacao_eventos").select("*").eq("formalizacao_id", f.id).order("created_at")).data ?? [],
  });
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ["formalizacoes"] });
    qc.invalidateQueries({ queryKey: ["eventos", f.id] });
  };
  const abrir = async (caminho: string) => {
    try {
      window.open(await urlDocumento(caminho), "_blank");
    } catch {
      toast.error("Não foi possível abrir.");
    }
  };
  const mudar = async (status: StatusFormalizacao, de: StatusFormalizacao[], tipo: string, descricao: string, extra: Record<string, unknown> = {}) => {
    setOcupado(true);
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase.from("formalizacoes").update({ status, ...extra }).eq("id", f.id).in("status", de).select("id");
    if (error || !data?.length) toast.error("Não foi possível atualizar.");
    else await supabase.from("formalizacao_eventos").insert({ formalizacao_id: f.id, user_id: u.user!.id, tipo, descricao, ator: "credor" });
    setOcupado(false);
    atualizar();
  };
  const exec = async (fn: () => Promise<void>) => {
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(false);
      atualizar();
    }
  };

  return (
    <Modal titulo="Formalização" onFechar={onFechar}>
      <Selo s={efetivo} />
      <div className="grid grid-cols-2 gap-2 text-xs">
        <p><span className="text-muted-foreground">Valor</span><br /><b>{brl(Number(f.valor_principal))}</b></p>
        <p><span className="text-muted-foreground">Juros</span><br /><b>{Number(f.taxa_juros_mensal).toLocaleString("pt-BR")}% ao mês · dia {f.dia_vencimento}</b></p>
        <p><span className="text-muted-foreground">Início</span><br /><b>{dataBR(f.data_inicio)}</b></p>
        <p><span className="text-muted-foreground">Vencimento</span><br /><b>{dataBR(f.data_vencimento)}</b></p>
        <p className="col-span-2"><span className="text-muted-foreground">Base dos juros</span><br /><b>{f.base_juros ? rotuloBaseJuros[f.base_juros as BaseJuros] : "Não definida (proposta antiga: valor original)"}</b></p>
      </div>
      {c.nome && (
        <div className="rounded-lg bg-muted p-2 text-[11px]">
          <b>{c.nome}</b> · CPF {formatarCpf(c.cpf ?? "")} · RG {c.rg}<br />
          Nasc. {c.nascimento ? dataBR(c.nascimento) : "—"} · {c.telefone} · {c.email}<br />
          {c.endereco} · CEP {c.cep}
        </div>
      )}
      <div className="space-y-1 text-xs">
        {f.anexos.map((a, i) => <Arq key={a} r={`${TIPOS_ANEXO[tipoDoAnexo(a)]} · anexo ${i + 1}`} onClick={() => abrir(a)} />)}
        {f.pdf_gerado && <Arq r="Promissória conferida pelo cliente" onClick={() => abrir(f.pdf_gerado!)} />}
        {f.pdf_cliente_assinado && <Arq r="Assinada pelo cliente" onClick={() => abrir(f.pdf_cliente_assinado!)} />}
        {f.pdf_final && <Arq r="Documento final (duas assinaturas)" onClick={() => abrir(f.pdf_final!)} />}
      </div>
      {loc ? (
        <div className="space-y-1 rounded-lg bg-muted p-2 text-[11px]">
          <p>
            <b>Localização no aceite</b> · {new Date(loc.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · margem de {Math.round(loc.precisao)} m
          </p>
          <p className={`font-semibold ${sit === "perto" ? "text-success" : sit === "distante" ? "text-destructive" : "text-warning"}`}>
            {sit === "perto"
              ? `Perto do endereço · ${loc.distancia} m`
              : sit === "distante"
                ? `Distante — conferir · ${Number(loc.distancia) >= 1000 ? `${(Number(loc.distancia) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km` : `${loc.distancia} m`} do endereço`
                : "Endereço não localizado no mapa — confira pelos links abaixo"}
          </p>
          {!localizacaoPrecisa(loc.precisao) && (
            <p className="text-warning">Leitura imprecisa: a margem passa do limite de {LIMITE_LOCALIZACAO_M} m. Confira com cuidado ou peça um novo envio.</p>
          )}
          <p className="flex flex-wrap gap-x-3 gap-y-1 font-semibold text-primary">
            <a href={mapaDoPonto(loc)} target="_blank" rel="noreferrer">Abrir onde o cliente estava</a>
            {c.endereco && <a href={mapaDoEndereco(c.endereco, c.cep ?? "")} target="_blank" rel="noreferrer">Abrir o endereço informado</a>}
          </p>
        </div>
      ) : (
        !!f.anexos.length && <p className="text-[11px] text-muted-foreground">Sem localização registrada (proposta anterior a essa exigência).</p>
      )}
      {f.motivo_rejeicao && <p className="text-[11px] text-destructive">Motivo: {f.motivo_rejeicao}</p>}

      {(efetivo === "AGUARDANDO_REVISAO_ADMINISTRADOR" || efetivo === "AGUARDANDO_ASSINATURA_CREDOR") && (
        <>
          <p className="text-[11px] text-muted-foreground">
            Abra os anexos e confira se o rosto da foto com o documento é o mesmo do RG/CNH, e se a localização do aceite bate com o comprovante de endereço (até 50 m). Ao aprovar, o empréstimo é cadastrado.
          </p>
          <button disabled={ocupado} onClick={() => exec(async () => {
            const de = ["AGUARDANDO_REVISAO_ADMINISTRADOR", "AGUARDANDO_ASSINATURA_CREDOR"];
            const { data: u } = await supabase.auth.getUser();
            const { data, error } = await supabase.from("formalizacoes").update({ status: "CONCLUIDO" }).eq("id", f.id).in("status", de).select("id");
            if (error || !data?.length) throw new Error("Não foi possível aprovar.");
            await supabase.from("formalizacao_eventos").insert({ formalizacao_id: f.id, user_id: u.user!.id, tipo: "APROVADO", descricao: "Credor conferiu os documentos e aprovou", ator: "credor" });
            const r = await supabase.rpc("efetivar_formalizacao", { _id: f.id });
            if (r.error) throw new Error(r.error.message);
            invalidarTudo();
            toast.success("Aprovado. Empréstimo cadastrado em Empréstimos.");
          })} className={`${btn} bg-primary text-primary-foreground`}>Aprovar e cadastrar empréstimo</button>
          <button disabled={ocupado} onClick={() => {
            const motivo = window.prompt("Motivo da rejeição:");
            if (motivo) mudar("REJEITADO", ["AGUARDANDO_REVISAO_ADMINISTRADOR", "AGUARDANDO_ASSINATURA_CREDOR"], "REJEITADO", `Rejeitado: ${motivo}`, { motivo_rejeicao: motivo });
          }} className={`${btn} border border-destructive text-destructive`}>Rejeitar</button>
        </>
      )}

      {efetivo === "CONCLUIDO" && !f.emprestimo_id && (
        <button disabled={ocupado} onClick={() => exec(async () => {
          const { error } = await supabase.rpc("efetivar_formalizacao", { _id: f.id });
          if (error) throw new Error(error.message);
          invalidarTudo();
          toast.success("Empréstimo cadastrado. Veja em Empréstimos.");
        })} className={`${btn} bg-primary text-primary-foreground`}>Efetivar empréstimo no sistema</button>
      )}
      {f.emprestimo_id && <p className="rounded-lg bg-success/10 p-2 text-[11px] text-success">Empréstimo já cadastrado no sistema.</p>}

      {["LINK_GERADO", "AGUARDANDO_PREENCHIMENTO", "AGUARDANDO_ASSINATURA_CLIENTE", "EXPIRADO"].includes(efetivo) && (
        <button disabled={ocupado} onClick={() => exec(async () => {
          const r = await renovar({ data: { id: f.id, validadeDias: 7 } });
          onLink(r.token);
        })} className={`${btn} border border-border`}>Gerar novo link (7 dias)</button>
      )}
      {!["CONCLUIDO", "REJEITADO", "CANCELADO"].includes(efetivo) && (
        <button disabled={ocupado} onClick={() => window.confirm("Cancelar esta formalização?") && mudar("CANCELADO", ["LINK_GERADO", "AGUARDANDO_PREENCHIMENTO", "AGUARDANDO_ASSINATURA_CLIENTE", "AGUARDANDO_REVISAO_ADMINISTRADOR", "AGUARDANDO_ASSINATURA_CREDOR"], "CANCELADO", "Cancelado pelo credor")} className="w-full text-xs font-semibold text-destructive">Cancelar formalização</button>
      )}

      <div>
        <h3 className="mb-2 text-xs font-bold">Linha do tempo</h3>
        <ol className="space-y-2 border-l border-border pl-3">
          {(eventos.data ?? []).map((e) => (
            <li key={e.id} className="text-[11px]">
              <p className="font-medium">{e.descricao}</p>
              <p className="text-muted-foreground">
                {new Date(e.created_at).toLocaleString("pt-BR")} · {e.ator === "cliente" ? "Cliente" : "Você"}{e.ip ? ` · IP ${e.ip}` : ""}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}

function Arq({ r, onClick }: { r: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center justify-between rounded-lg border border-border px-3 py-2 text-left">
      {r} <ExternalLink className="size-3.5 text-muted-foreground" />
    </button>
  );
}
