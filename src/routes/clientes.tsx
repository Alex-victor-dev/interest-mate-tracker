import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { useClientes, useCobrancas, useEmprestimos, useInvalidarTudo } from "@/hooks/useDados";
import { useProtegido } from "@/hooks/useAuth";
import { excluirCliente, salvarCliente } from "@/lib/db";
import { brl, brlCompact, type Cliente } from "@/lib/finance";

export const Route = createFileRoute("/clientes")({
  head: () => ({
    meta: [
      { title: "Clientes e Saldos — CrediFlux" },
      {
        name: "description",
        content:
          "Cadastre clientes e acompanhe quanto cada um tem de principal emprestado e de juros já pagos.",
      },
      { property: "og:title", content: "Clientes e Saldos — CrediFlux" },
      {
        property: "og:description",
        content: "Cadastro de clientes com principal emprestado e juros recebidos por pessoa.",
      },
    ],
  }),
  component: ClientesPage,
});

type Formulario = { id?: string; nome: string; telefone: string; observacoes: string };

function ClientesPage() {
  const { session, carregando } = useProtegido();
  const ativo = !!session;
  const clientes = useClientes(ativo);
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const invalidar = useInvalidarTudo();
  const [form, setForm] = useState<Formulario | null>(null);

  const linhas = useMemo(() => {
    const emp = emprestimos.data ?? [];
    const cob = cobrancas.data ?? [];
    return (clientes.data ?? []).map((c) => {
      const meus = emp.filter((e) => e.cliente_id === c.id);
      const principal = meus
        .filter((e) => e.status === "ativo")
        .reduce((s, e) => s + e.valor_principal, 0);
      const juros = cob
        .filter((x) => meus.some((e) => e.id === x.emprestimo_id))
        .reduce((s, x) => s + (x.valor_pago ?? 0), 0);
      return { cliente: c, principal, juros, ativos: meus.filter((e) => e.status === "ativo").length };
    });
  }, [clientes.data, emprestimos.data, cobrancas.data]);

  const remover = async (c: Cliente) => {
    if (!confirm(`Excluir ${c.nome} e todos os seus empréstimos?`)) return;
    try {
      await excluirCliente(c.id);
      invalidar();
      toast.success("Cliente excluído");
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Erro ao excluir");
    }
  };

  if (carregando || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-xs text-muted-foreground">Carregando…</p>
      </div>
    );
  }

  return (
    <AppShell titulo="Clientes" subtitulo="Cadastro e saldos por pessoa">
      <button
        onClick={() => setForm({ nome: "", telefone: "", observacoes: "" })}
        className="w-full rounded-lg bg-secondary py-2.5 text-xs font-medium text-secondary-foreground"
      >
        Novo cliente
      </button>

      {linhas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
          Nenhum cliente cadastrado ainda.
        </div>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          {linhas.map(({ cliente, principal, juros, ativos }) => (
            <div key={cliente.id} className="flex items-center gap-3 p-3">
              <div className="grid size-10 place-items-center rounded-lg border border-border bg-muted text-xs font-bold text-muted-foreground">
                {cliente.nome.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{cliente.nome}</p>
                <p className="text-[10px] text-muted-foreground">
                  {cliente.telefone || "sem telefone"} · {ativos} ativo(s)
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Principal {brlCompact(principal)} ·{" "}
                  <span className="font-semibold text-success">{brl(juros)} em juros</span>
                </p>
              </div>
              <div className="flex gap-1">
                <button
                  aria-label="Editar"
                  onClick={() =>
                    setForm({
                      id: cliente.id,
                      nome: cliente.nome,
                      telefone: cliente.telefone ?? "",
                      observacoes: cliente.observacoes ?? "",
                    })
                  }
                  className="rounded-lg border border-border p-2 text-muted-foreground"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  aria-label="Excluir"
                  onClick={() => remover(cliente)}
                  className="rounded-lg border border-border p-2 text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {form && (
        <ClienteForm
          form={form}
          onFechar={() => setForm(null)}
          onSalvo={() => {
            invalidar();
            setForm(null);
          }}
        />
      )}
    </AppShell>
  );
}

function ClienteForm({
  form,
  onFechar,
  onSalvo,
}: {
  form: Formulario;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [estado, setEstado] = useState(form);
  const [salvando, setSalvando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      await salvarCliente(estado);
      toast.success(form.id ? "Cliente atualizado" : "Cliente cadastrado");
      onSalvo();
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Erro ao salvar");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={form.id ? "Editar cliente" : "Novo cliente"} onFechar={onFechar}>
      <form onSubmit={enviar} className="space-y-3">
        <Campo rotulo="Nome">
          <input
            required
            value={estado.nome}
            onChange={(e) => setEstado({ ...estado, nome: e.target.value })}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </Campo>
        <Campo rotulo="Telefone">
          <input
            value={estado.telefone}
            onChange={(e) => setEstado({ ...estado, telefone: e.target.value })}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </Campo>
        <Campo rotulo="Observações">
          <textarea
            rows={3}
            value={estado.observacoes}
            onChange={(e) => setEstado({ ...estado, observacoes: e.target.value })}
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
          />
        </Campo>
        <button
          type="submit"
          disabled={salvando}
          className="w-full rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground disabled:opacity-60"
        >
          Salvar
        </button>
      </form>
    </Modal>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {rotulo}
      </span>
      {children}
    </label>
  );
}
