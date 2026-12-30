import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, History, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { AcessoClienteDialog } from "@/components/AcessoClienteDialog";
import { Modal } from "@/components/Modal";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { useClientes, useCobrancas, useDocumentos, useEmprestimos, useSincronizacao } from "@/hooks/useDados";
import { anexarDocumentoCliente, excluirCliente, salvarCliente, urlDocumento } from "@/lib/db";
import { brl, dataBR, jurosMensal, statusCobranca } from "@/lib/finance";

export const Route = createFileRoute("/clientes")({
  head: () => ({
    meta: [
      { title: "Clientes — Meu Controle de Empréstimos" },
      { name: "description", content: "Clientes com CPF, telefone, histórico de empréstimos e documentos." },
      { property: "og:title", content: "Clientes — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Cadastro de clientes e seus documentos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ClientesPage,
});

const cpfBR = (cpf: string | null) =>
  cpf && cpf.length === 11 ? cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : "—";

function ClientesPage() {
  const { session, carregando } = useProtegido();
  const [aberto, setAberto] = useState<string | null>(null);
  const qc = useQueryClient();
  const [excluindo, setExcluindo] = useState(false);
  const [editando, setEditando] = useState<{ id: string; nome: string; cpf: string; telefone: string; observacoes: string; antecipacao_ativa: boolean; antecipacao_dias: number; antecipacao_desconto: number } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [acessoDe, setAcessoDe] = useState<{ id: string; nome: string; telefone: string | null } | null>(null);

  const salvarEdicao = async () => {
    if (!editando) return;
    const cpf = editando.cpf.replace(/\D/g, "");
    if (!editando.nome.trim()) { toast.error("Informe o nome."); return; }
    if (cpf && cpf.length !== 11) { toast.error("CPF precisa ter 11 números."); return; }
    if (!Number.isInteger(editando.antecipacao_dias) || editando.antecipacao_dias < 2 || editando.antecipacao_dias > 365 || !Number.isFinite(editando.antecipacao_desconto) || editando.antecipacao_desconto < 0) { toast.error("Informe antecedência de 2 a 365 dias e desconto válido."); return; }
    setSalvando(true);
    try {
      await salvarCliente({ ...editando, nome: editando.nome.trim(), cpf });
      await qc.invalidateQueries();
      setEditando(null);
      toast.success("Cliente atualizado.");
    } catch (e) {
      const msg = String((e as { message?: string })?.message ?? "");
      toast.error(msg.includes("duplicate") ? "Já existe outro cliente com esse CPF." : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  };
  const ativo = !!session;
  useSincronizacao(ativo);
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const documentos = useDocumentos(ativo);

  if (carregando || !session) return <Carregando />;
  if (clientes.isLoading || emprestimos.isLoading || cobrancas.isLoading || documentos.isLoading)
    return <Carregando />;

  const abrirDoc = async (caminho: string) => {
    try {
      window.open(await urlDocumento(caminho), "_blank");
    } catch {
      toast.error("Não foi possível abrir o documento.");
    }
  };

  const excluir = async (id: string, nome: string, qtd: number) => {
    const aviso = qtd
      ? `Excluir ${nome}? Os ${qtd} empréstimo(s), juros e documentos dele também serão apagados.`
      : `Excluir ${nome}?`;
    if (!window.confirm(aviso)) return;
    setExcluindo(true);
    try {
      await excluirCliente(id);
      setAberto(null);
      await qc.invalidateQueries();
      toast.success("Cliente excluído.");
    } catch {
      toast.error("Não foi possível excluir o cliente.");
    } finally {
      setExcluindo(false);
    }
  };

  return (
    <AppShell titulo="Clientes" subtitulo="Cadastro, histórico e documentos">
      {(clientes.data ?? []).length === 0 && (
        <p className="rounded-xl border border-border bg-card p-4 text-center text-xs text-muted-foreground">
          Nenhum cliente ainda. Importe uma promissória na aba <b>Importar</b> para cadastrar o primeiro.
        </p>
      )}
      <div className="space-y-3">
        {(clientes.data ?? []).map((c) => {
          const emps = (emprestimos.data ?? []).filter((e) => e.cliente_id === c.id);
          const docs = (documentos.data ?? []).filter((d) => d.cliente_id === c.id);
          const principalAtivo = emps
            .filter((e) => e.status === "ativo")
            .reduce((s, e) => s + e.valor_principal, 0);
          const jurosRecebidos = (cobrancas.data ?? [])
            .filter((cb) => emps.some((e) => e.id === cb.emprestimo_id))
            .reduce((s, cb) => s + (cb.valor_pago ?? 0), 0);
          const exp = aberto === c.id;
          return (
            <div key={c.id} className="rounded-xl border border-border bg-card">
              <button onClick={() => setAberto(exp ? null : c.id)} className="flex w-full items-center gap-3 p-3 text-left">
                <div className="grid size-10 place-items-center rounded-lg bg-muted text-xs font-bold text-muted-foreground">
                  {c.nome.split(" ").pop()?.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.nome}</p>
                  <p className="text-[11px] text-muted-foreground">
                    CPF {cpfBR(c.cpf)}{c.telefone ? ` · ${c.telefone}` : ""}
                  </p>
                </div>
                <span className="text-[11px] text-muted-foreground">{emps.length} empr.</span>
              </button>
              {exp && (
                <div className="space-y-3 border-t border-border p-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-muted p-2">
                      <p className="text-muted-foreground">Principal ativo</p>
                      <p className="font-semibold">{brl(principalAtivo)}</p>
                    </div>
                    <div className="rounded-lg bg-muted p-2">
                      <p className="text-muted-foreground">Juros recebidos</p>
                      <p className="font-semibold text-success">{brl(jurosRecebidos)}</p>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Histórico</p>
                    {emps.length === 0 && <p className="py-1 text-xs text-muted-foreground">Nenhum empréstimo.</p>}
                    {emps.map((e) => {
                      const atrasadas = (cobrancas.data ?? []).filter(
                        (cb) => cb.emprestimo_id === e.id && statusCobranca(cb) === "atrasado",
                      ).length;
                      return (
                        <div key={e.id} className="flex items-center justify-between py-1 text-xs">
                          <span>
                            {dataBR(e.data_emprestimo)} · {brl(e.valor_principal)} · juros {brl(jurosMensal(e))}/mês
                          </span>
                          {e.status === "renegociado" ? (
                            <span className="text-xs font-semibold text-primary">Renegociado</span>
                          ) : e.status === "quitado" ? (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                              Quitado
                            </span>
                          ) : atrasadas > 0 ? (
                            <StatusBadge status="atrasado" />
                          ) : (
                            <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold uppercase text-success">
                              Ativo
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">Documentos</p>
                    {docs.length === 0 && <p className="py-1 text-xs text-muted-foreground">Nenhum documento.</p>}
                    {docs.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => abrirDoc(d.caminho)}
                        className="flex w-full items-center gap-2 py-1 text-left text-xs text-primary"
                      >
                        <FileText className="size-3.5" /> {d.nome_arquivo}
                      </button>
                    ))}
                    <AnexarDocumento clienteId={c.id} />
                  </div>
                  <Link
                    to="/formalizacao"
                    search={{ nova: true, cliente: c.id }}
                    className="flex w-full items-center justify-center gap-1 rounded-lg bg-primary py-2 text-xs font-semibold text-primary-foreground"
                  >
                    <Plus className="size-3.5" /> Novo empréstimo (com assinatura)
                  </Link>
                  <Link
                    to="/repasses"
                    search={{ cliente: c.id }}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-semibold"
                  >
                    <History className="size-3.5" /> Lançar empréstimo passado
                  </Link>
                  <button
                    onClick={() => setAcessoDe({ id: c.id, nome: c.nome, telefone: c.telefone })}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-semibold"
                  >
                    <KeyRound className="size-3.5" /> Gerar acesso do cliente
                  </button>
                  <button
                    onClick={() =>
                      setEditando({ id: c.id, nome: c.nome, cpf: c.cpf ?? "", telefone: c.telefone ?? "", observacoes: c.observacoes ?? "", antecipacao_ativa: c.antecipacao_ativa ?? false, antecipacao_dias: c.antecipacao_dias ?? 7, antecipacao_desconto: c.antecipacao_desconto ?? 5 })
                    }
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs font-semibold"
                  >
                    <Pencil className="size-3.5" /> Editar dados
                  </button>
                  <p className="rounded-lg bg-muted p-2 text-xs">Antecipação: {c.antecipacao_ativa ? `${brl(c.antecipacao_desconto ?? 5)} de desconto com pelo menos ${c.antecipacao_dias ?? 7} dias de antecedência` : "desativada"}. Configure em Editar dados.</p>
                  <button
                    disabled={excluindo}
                    onClick={() => excluir(c.id, c.nome, emps.length)}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-destructive/40 py-2 text-xs font-semibold text-destructive disabled:opacity-50"
                  >
                    <Trash2 className="size-3.5" /> {excluindo ? "Excluindo..." : "Excluir cliente"}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {acessoDe && <AcessoClienteDialog cliente={acessoDe} onFechar={() => setAcessoDe(null)} />}
      {editando && (
        <Modal titulo="Editar cliente" onFechar={() => setEditando(null)}>
          {([
            ["nome", "Nome", "text"],
            ["cpf", "CPF", "numeric"],
            ["telefone", "Telefone", "tel"],
            ["observacoes", "Observações", "text"],
          ] as const).map(([k, rotulo, modo]) => (
            <label key={k} className="block text-xs">
              <span className="mb-1 block text-muted-foreground">{rotulo}</span>
              <input
                inputMode={modo === "text" ? undefined : modo}
                value={editando[k]}
                onChange={(ev) => setEditando({ ...editando, [k]: ev.target.value })}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </label>
          ))}
          <fieldset className="space-y-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-semibold">Desconto por antecipação</legend>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={editando.antecipacao_ativa} onChange={(e) => setEditando({ ...editando, antecipacao_ativa: e.target.checked })} /> Ativar incentivo para este cliente</label>
            <label className="block text-xs">Antecedência mínima (dias)<input type="number" min="2" max="365" value={editando.antecipacao_dias} onChange={(e) => setEditando({ ...editando, antecipacao_dias: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></label>
            <label className="block text-xs">Desconto (R$)<input type="number" min="0" step="0.01" value={editando.antecipacao_desconto} onChange={(e) => setEditando({ ...editando, antecipacao_desconto: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" /></label>
            <p className="text-xs text-muted-foreground">Padrão: 7 dias. Na véspera, o lembrete não oferece desconto fora dessa regra. Envio manual pelo WhatsApp.</p>
          </fieldset>
          <button
            disabled={salvando}
            onClick={salvarEdicao}
            className="w-full rounded-lg bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </Modal>
      )}
    </AppShell>
  );
}

const TIPOS_DOC = ["RG ou CNH", "CPF", "Comprovante de endereço", "Comprovante de renda", "Outro documento"];

function AnexarDocumento({ clienteId }: { clienteId: string }) {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState(TIPOS_DOC[0] ?? "");
  const [enviando, setEnviando] = useState(false);
  return (
    <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
      <select aria-label="Tipo de documento" value={tipo} onChange={(e) => setTipo(e.target.value)} className="h-10 min-w-0 rounded-lg border border-border bg-background px-2 text-xs">
        {TIPOS_DOC.map((t) => <option key={t}>{t}</option>)}
      </select>
      <label className={`flex h-10 cursor-pointer items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground ${enviando ? "pointer-events-none opacity-50" : ""}`}>
        <Plus className="size-3.5" /> {enviando ? "Enviando…" : "Anexar"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="hidden"
          onChange={async (e) => {
            const arq = e.target.files?.[0];
            e.target.value = "";
            if (!arq) return;
            setEnviando(true);
            try {
              await anexarDocumentoCliente(clienteId, tipo, arq);
              await qc.invalidateQueries({ queryKey: ["documentos"] });
              toast.success("Documento anexado.");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Não foi possível anexar.");
            } finally {
              setEnviando(false);
            }
          }}
        />
      </label>
    </div>
  );
}
