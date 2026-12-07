import { useState } from "react";
import { toast } from "sonner";

import { Modal } from "@/components/Modal";
import { registrarPagamento } from "@/lib/db";
import { blocosDeAtraso, brl, diasDeAtraso, hojeISO, valorComAtraso, type Cobranca } from "@/lib/finance";

export function PagamentoDialog({
  cobranca,
  nomeCliente,
  onFechar,
  onSalvo,
  jurosDiario = 0,
  cadaDias = 1,
}: {
  jurosDiario?: number;
  cadaDias?: number;
  cobranca: Cobranca;
  nomeCliente: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [valor, setValor] = useState(String(valorComAtraso(cobranca, jurosDiario, hojeISO(), cadaDias)).replace(".", ","));
  const [data, setData] = useState(hojeISO());
  const [salvando, setSalvando] = useState(false);
  const dias = diasDeAtraso(cobranca);
  const blocos = blocosDeAtraso(dias, cadaDias);

  const salvar = async () => {
    const numero = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!(numero > 0)) {
      toast.error("Informe um valor válido.");
      return;
    }
    setSalvando(true);
    try {
      await registrarPagamento({ cobranca_id: cobranca.id, valor_pago: numero, data_pagamento: data });
      toast.success("Pagamento registrado");
      onSalvo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao registrar pagamento");
      setSalvando(false);
    }
  };

  return (
    <Modal titulo={`Pagamento de juros — ${nomeCliente}`} onFechar={onFechar}>
      <p className="text-xs text-muted-foreground">
        Previsto: <b>{brl(cobranca.valor_previsto)}</b>
        {jurosDiario > 0 && blocos > 0 && (
          <>
            {" "}+ {cadaDias > 1 ? `${blocos}× ${brl(jurosDiario)} (${dias}d, a cada ${cadaDias}d)` : `${dias} dia(s) × ${brl(jurosDiario)}`} = <b>{brl(valorComAtraso(cobranca, jurosDiario, hojeISO(), cadaDias))}</b>
          </>
        )}
      </p>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Valor pago (R$)</span>
        <input
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          inputMode="decimal"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase text-muted-foreground">Data do pagamento</span>
        <input
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <button
        disabled={salvando}
        onClick={salvar}
        className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        {salvando ? "Salvando…" : "Confirmar pagamento"}
      </button>
    </Modal>
  );
}
