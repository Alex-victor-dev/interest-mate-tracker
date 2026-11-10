import { useState } from "react";
import { toast } from "sonner";

import { Modal } from "@/components/Modal";
import { registrarPagamento } from "@/lib/db";
import { brl, hojeISO, type Cobranca } from "@/lib/finance";

export function PagamentoDialog({
  cobranca,
  nomeCliente,
  onFechar,
  onSalvo,
}: {
  cobranca: Cobranca;
  nomeCliente: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [valor, setValor] = useState(String(cobranca.valor_previsto).replace(".", ","));
  const [data, setData] = useState(hojeISO());
  const [salvando, setSalvando] = useState(false);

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
