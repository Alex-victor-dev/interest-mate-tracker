import { Download } from "lucide-react";

import { baixarCSV } from "@/lib/csv";
import {
  brl,
  dataBR,
  jurosMensal,
  mesAtual,
  resumoJurosMes,
  statusCobranca,
  type Cliente,
  type Cobranca,
  type Emprestimo,
} from "@/lib/finance";

/** Número no formato que o Excel em português entende: vírgula decimal. */
const num = (v: number) => v.toFixed(2).replace(".", ",");

type Props = {
  clientes: Cliente[];
  emprestimos: Emprestimo[];
  cobrancas: Cobranca[];
};

/** Resumo do mês corrente e exportação das planilhas. */
export function RelatorioMes({ clientes, emprestimos, cobrancas }: Props) {
  const mes = mesAtual();
  const nomeDe = (id: string) =>
    emprestimos.find((e) => e.id === id)
      ? (clientes.find((c) => c.id === emprestimos.find((e) => e.id === id)!.cliente_id)?.nome ?? "—")
      : "—";

  const jurosMes = resumoJurosMes(cobrancas, mes);
  const recebidoMes = jurosMes.recebido;
  const previstoMes = cobrancas
    .filter((c) => c.mes_referencia === mes)
    .reduce((s, c) => s + c.valor_previsto, 0);
  const atrasadas = cobrancas.filter((c) => statusCobranca(c) === "atrasado");
  const totalAtraso = atrasadas.reduce((s, c) => s + c.valor_previsto, 0);
  const clientesEmAtraso = new Set(
    atrasadas.map((c) => nomeDe(c.emprestimo_id)).filter((n) => n !== "—"),
  ).size;
  const quitadoMes = emprestimos
    .filter((e) => e.status === "quitado" && e.data_quitacao?.startsWith(mes.slice(0, 7)))
    .reduce((s, e) => s + e.valor_principal, 0);

  const linhas = [
    { rotulo: "Juros recebidos no mês", valor: brl(recebidoMes), cor: "text-success" },
    { rotulo: "Juros previstos no mês", valor: brl(previstoMes) },
    { rotulo: "Total de juros do mês", valor: brl(jurosMes.total) },
    { rotulo: "Em atraso", valor: brl(totalAtraso), cor: "text-destructive" },
    { rotulo: "Clientes em atraso", valor: String(clientesEmAtraso), cor: "text-destructive" },
    { rotulo: "Principal quitado no mês", valor: brl(quitadoMes) },
  ];

  const jurosDoCliente = (clienteId: string) =>
    cobrancas
      .filter((c) => {
        const emp = emprestimos.find((e) => e.id === c.emprestimo_id);
        return emp?.cliente_id === clienteId && c.data_pagamento;
      })
      .reduce((s, c) => s + (c.valor_pago ?? 0), 0);

  const baixarClientes = () =>
    baixarCSV(
      `clientes-${mes}.csv`,
      [
        ["Nome", "CPF", "Telefone", "Principal em aberto", "Juros recebidos", "Empréstimos ativos"],
        ...clientes.map((c) => {
          const ativos = emprestimos.filter((e) => e.cliente_id === c.id && e.status === "ativo");
          return [
            c.nome,
            c.cpf ?? "",
            c.telefone ?? "",
            num(ativos.reduce((s, e) => s + e.valor_principal, 0)),
            num(jurosDoCliente(c.id)),
            String(ativos.length),
          ];
        }),
      ],
    );

  const baixarEmprestimos = () =>
    baixarCSV(
      `emprestimos-${mes}.csv`,
      [
        ["Cliente", "Principal", "Juros ao mês (%)", "Data do empréstimo", "Dia de vencimento", "Situação", "Juros por mês", "Juros recebidos", "Em aberto"],
        ...emprestimos.map((e) => {
          const doCliente = cobrancas.filter((c) => c.emprestimo_id === e.id);
          const recebido = doCliente.reduce((s, c) => s + (c.valor_pago ?? 0), 0);
          const emAberto = doCliente
            .filter((c) => statusCobranca(c) !== "pago")
            .reduce((s, c) => s + c.valor_previsto, 0);
          return [
            nomeDe(e.id),
            num(e.valor_principal),
            String(e.taxa_juros_mensal).replace(".", ","),
            dataBR(e.data_emprestimo),
            String(e.dia_vencimento),
            e.status === "renegociado" ? "Renegociado" : e.status === "ativo" ? "Ativo" : "Quitado",
            num(jurosMensal(e)),
            num(recebido),
            num(e.status === "ativo" ? e.valor_principal + emAberto : 0),
          ];
        }),
      ],
    );

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">Relatório de {mes.slice(5, 7)}/{mes.slice(2, 4)}</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {linhas.map((l) => (
          <div key={l.rotulo} className="rounded-xl border border-border bg-card p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{l.rotulo}</p>
            <p className={`mt-1 text-base font-bold ${l.cor ?? ""}`}>{l.valor}</p>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button onClick={baixarClientes} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-card py-2 text-[11px] font-semibold">
          <Download className="size-3.5" /> Planilha de clientes
        </button>
        <button onClick={baixarEmprestimos} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-border bg-card py-2 text-[11px] font-semibold">
          <Download className="size-3.5" /> Planilha de empréstimos
        </button>
      </div>
    </section>
  );
}
