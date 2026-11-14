import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell, Carregando, StatusBadge } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { useClientes, useCobrancas, useDocumentos, useEmprestimos, useSincronizacao } from "@/hooks/useDados";
import { excluirCliente, urlDocumento } from "@/lib/db";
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
                          {e.status === "quitado" ? (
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
                  </div>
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
    </AppShell>
  );
}
