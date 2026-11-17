import { CalendarCheck, FileText, KeyRound, Mail, Zap } from "lucide-react";

/** Boas-vindas do link do cliente: nada da proposta é carregado antes da escolha. */
export function Convite({ onCodigo, onConta }: { onCodigo: () => void; onConta: () => void }) {
  const itens = [
    { i: FileText, t: "Seu contrato sempre à mão" },
    { i: CalendarCheck, t: "Acompanhe pagamentos e vencimentos" },
    { i: Zap, t: "Acesso mais fácil nas próximas vezes" },
  ];
  return (
    <div className="min-h-screen bg-gradient-to-b from-primary/10 to-background px-5 py-8 font-sans text-foreground">
      <div className="mx-auto max-w-sm">
        <p className="text-center text-sm font-bold tracking-tight">Juros em Dia</p>
        <p className="mx-auto mt-6 flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary">
          <Mail className="size-3.5" /> Convite do seu credor
        </p>
        <h1 className="mt-4 text-center text-3xl font-bold leading-tight tracking-tight">Acompanhe tudo em um só lugar.</h1>
        <p className="mt-3 text-center text-sm text-muted-foreground">
          Crie sua conta para voltar ao sistema com mais facilidade nos próximos acessos.
        </p>
        <ul className="mt-6 space-y-3">
          {itens.map(({ i: I, t }) => (
            <li key={t} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm font-medium">
              <span className="rounded-lg bg-primary/10 p-2 text-primary"><I className="size-4" /></span>
              {t}
            </li>
          ))}
        </ul>
        <button onClick={onConta} className="mt-6 w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground">
          Criar minha conta
        </button>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">O cadastro é opcional.</p>
        <button onClick={onCodigo} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-card py-3 text-sm font-medium">
          <KeyRound className="size-4" /> Continuar só com o código, sem cadastro
        </button>
        <p className="mt-4 rounded-lg bg-muted p-3 text-[11px] text-muted-foreground">
          Você também pode acessar sem criar conta, usando o link ou código que recebeu do seu credor.
        </p>
      </div>
    </div>
  );
}
