import { createFileRoute } from "@tanstack/react-router";
import { FileUp, Loader2, Trash2 } from "lucide-react";
import { useState } from "react";

import { AppShell, Carregando } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";
import { extrairDados, type DadosExtraidos } from "@/lib/extrairDados";
import { buscarClientePorCpf, salvarDocumento } from "@/lib/salvarDocumento";
import { baseDaEscolha, opcoesBaseContrato, type EscolhaBase } from "@/lib/baseJuros";
import { toast } from "sonner";
import { useEffect } from "react";

function ClienteExistente({ cpf }: { cpf: string }) {
  const [nome, setNome] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let vivo = true;
    buscarClientePorCpf(cpf).then((c) => vivo && setNome(c?.nome ?? null));
    return () => {
      vivo = false;
    };
  }, [cpf]);
  if (nome === undefined) return null;
  return (
    <p className={`mt-3 rounded-lg px-3 py-2 text-[11px] ${nome ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}>
      {nome ? `Cliente já cadastrado: ${nome} — o empréstimo será vinculado a ele.` : "Cliente novo — será cadastrado ao salvar."}
    </p>
  );
}

export const Route = createFileRoute("/importar")({
  head: () => ({
    meta: [
      { title: "Importar documentos — Meu Controle de Empréstimos" },
      { name: "description", content: "Envie PDFs de reconhecimento de dívida e promissórias para conferência." },
      { property: "og:title", content: "Importar documentos — Meu Controle de Empréstimos" },
      { property: "og:description", content: "Upload e conferência de documentos assinados pelo GOV.BR." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ImportarPage,
});

type Item = {
  id: string;
  arquivo: File;
  estado: "lendo" | "pronto" | "erro" | "salvo";
  salvando?: boolean;
  msg?: string;
  ocr?: boolean;
  dados: DadosExtraidos;
  base?: EscolhaBase;
};

const vazio: DadosExtraidos = { nome: "", cpf: "", valor: "", taxa: "", dataEmprestimo: "", vencimento: "" };

const CAMPOS: { k: keyof DadosExtraidos; rotulo: string; ph: string }[] = [
  { k: "nome", rotulo: "Nome completo", ph: "Nome do devedor" },
  { k: "cpf", rotulo: "CPF", ph: "000.000.000-00" },
  { k: "valor", rotulo: "Valor emprestado (R$)", ph: "0,00" },
  { k: "taxa", rotulo: "Taxa informada (%)", ph: "0" },
  { k: "dataEmprestimo", rotulo: "Data do empréstimo", ph: "dd/mm/aaaa" },
  { k: "vencimento", rotulo: "Vencimento", ph: "dd/mm/aaaa" },
];

function ImportarPage() {
  const { session, carregando } = useProtegido();
  const [itens, setItens] = useState<Item[]>([]);
  if (carregando || !session) return <Carregando />;

  const atualizar = (id: string, p: Partial<Item>) =>
    setItens((l) => l.map((i) => (i.id === id ? { ...i, ...p } : i)));

  const adicionar = async (files: File[]) => {
    const novos = files.map((arquivo) => ({
      id: crypto.randomUUID(),
      arquivo,
      estado: "lendo" as const,
      msg: "Lendo texto do PDF…",
      dados: vazio,
    }));
    setItens((l) => [...l, ...novos]);
    const { lerPdf } = await import("@/lib/lerPdf");
    for (const n of novos) {
      try {
        const { texto, ocr } = await lerPdf(n.arquivo, (msg) => atualizar(n.id, { msg }));
        atualizar(n.id, { estado: "pronto", ocr, dados: extrairDados(texto) });
      } catch (e) {
        console.error(e);
        atualizar(n.id, { estado: "erro", msg: "Não foi possível ler este arquivo. Preencha manualmente." });
      }
    }
  };

  const salvar = async (it: Item) => {
    if (!it.base) { toast.error("Informe a base dos juros que consta no contrato (ou \"Não definida\")."); return; }
    atualizar(it.id, { salvando: true });
    try {
      const { clienteNome } = await salvarDocumento(it.dados, it.arquivo, baseDaEscolha(it.base));
      atualizar(it.id, { estado: "salvo", msg: clienteNome, salvando: false });
      toast.success(`Empréstimo salvo para ${clienteNome}`);
    } catch (e) {
      atualizar(it.id, { salvando: false });
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    }
  };

  return (
    <AppShell titulo="Importar documentos" subtitulo="Promissórias e reconhecimentos de dívida (PDF)">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-card p-8 text-center">
        <FileUp className="size-8 text-primary" />
        <span className="text-sm font-medium">Selecione um ou mais PDFs</span>
        <span className="text-[11px] text-muted-foreground">A leitura é feita no seu aparelho, sem serviços pagos</span>
        <input
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            adicionar(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>

      {itens.map((it) => {
        const cpfNum = it.dados.cpf.replace(/\D/g, "");
        const faltando = CAMPOS.filter((c) => !it.dados[c.k]).length;
        return (
          <div key={it.id} className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{it.arquivo.name}</p>
                {it.estado === "lendo" && (
                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Loader2 className="size-3 animate-spin" /> {it.msg}
                  </p>
                )}
                {it.estado === "erro" && <p className="text-[11px] text-destructive">{it.msg}</p>}
                {it.estado === "pronto" && (
                  <p className="text-[11px] text-muted-foreground">
                    {it.ocr ? "Lido por OCR (confira com atenção). " : "Texto lido do PDF. "}
                    {faltando ? `${faltando} campo(s) não encontrado(s).` : "Todos os campos encontrados."}
                  </p>
                )}
              </div>
              <button
                aria-label="Remover"
                onClick={() => setItens((l) => l.filter((x) => x.id !== it.id))}
                className="rounded-lg border border-border p-2 text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>

            {it.estado !== "lendo" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {CAMPOS.map((c) => (
                    <label key={c.k} className="block">
                      <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">{c.rotulo}</span>
                      <input
                        value={it.dados[c.k]}
                        placeholder={c.ph}
                        onChange={(e) => atualizar(it.id, { dados: { ...it.dados, [c.k]: e.target.value } })}
                        className={`w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary ${it.dados[c.k] ? "border-border" : "border-warning"}`}
                      />
                    </label>
                  ))}
                </div>
                <label className="mt-3 block">
                  <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Base dos juros no contrato assinado</span>
                  <select
                    value={it.base ?? ""}
                    disabled={it.estado === "salvo"}
                    onChange={(e) => atualizar(it.id, { base: e.target.value as EscolhaBase })}
                    className={`w-full rounded-lg border bg-background px-3 py-2 text-sm ${it.base ? "border-border" : "border-warning"}`}
                  >
                    <option value="">Escolha conforme o documento…</option>
                    {opcoesBaseContrato.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                  </select>
                  <span className="mt-1 block text-[11px] text-muted-foreground">Se o documento não diz, use "Não definida": nada é atribuído e o cálculo atual é mantido.</span>
                </label>
                {cpfNum.length === 11 && <ClienteExistente cpf={cpfNum} />}
                {it.estado === "salvo" ? (
                  <p className="mt-3 rounded-lg bg-success/10 px-3 py-2 text-center text-xs font-medium text-success">
                    Salvo para {it.msg}
                  </p>
                ) : (
                  <button
                    disabled={it.salvando}
                    onClick={() => salvar(it)}
                    className="mt-3 w-full rounded-lg bg-primary py-2 text-xs font-medium text-primary-foreground disabled:opacity-60"
                  >
                    {it.salvando ? "Salvando…" : "Salvar empréstimo e documento"}
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}
    </AppShell>
  );
}
