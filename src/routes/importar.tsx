import { createFileRoute } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { useState } from "react";

import { AppShell, Carregando } from "@/components/AppShell";
import { useProtegido } from "@/hooks/useAuth";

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

const camposConferencia = ["Nome", "CPF", "Valor emprestado", "Taxa informada", "Data do empréstimo", "Vencimento"];

function ImportarPage() {
  const { session, carregando } = useProtegido();
  const [arquivos, setArquivos] = useState<File[]>([]);
  if (carregando || !session) return <Carregando />;

  return (
    <AppShell titulo="Importar documentos" subtitulo="Promissórias e reconhecimentos de dívida (PDF)">
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-card p-8 text-center">
        <FileUp className="size-8 text-primary" />
        <span className="text-sm font-medium">Selecione um ou mais PDFs</span>
        <span className="text-[11px] text-muted-foreground">A leitura automática será ativada na próxima etapa</span>
        <input
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(e) => setArquivos(Array.from(e.target.files ?? []))}
        />
      </label>

      {arquivos.map((a) => (
        <div key={a.name} className="rounded-xl border border-border bg-card p-4">
          <p className="mb-3 text-sm font-medium">{a.name}</p>
          <p className="mb-3 text-[11px] text-muted-foreground">Conferência — confira e corrija antes de salvar.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {camposConferencia.map((c) => (
              <label key={c} className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">{c}</span>
                <input className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" placeholder="—" />
              </label>
            ))}
          </div>
          <button disabled className="mt-3 w-full rounded-lg bg-primary py-2 text-xs font-medium text-primary-foreground opacity-60">
            Salvar (em breve)
          </button>
        </div>
      ))}
    </AppShell>
  );
}
