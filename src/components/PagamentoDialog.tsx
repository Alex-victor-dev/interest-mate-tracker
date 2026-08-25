import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Modal } from "@/components/Modal";
import { useInvalidarTudo } from "@/hooks/useDados";
import { registrarPagamento } from "@/lib/db";
import { brl, dataBR, hojeISO, nomeMes, type Cobranca } from "@/lib/finance";

export function PagamentoDialog({
  cobranca,
  onFechar,
  onSucesso,
}: {
  cobranca: Cobranca | null;
  onFechar: () => void;
  onSucesso?: () => void;
}) {
  const [valor, setValor] = useState("");
  const [data, setData] = useState(hojeISO());
  const [salvando, setSalvando] = useState(false);
  const invalidar = useInvalidarTudo();

  useEffect(() => {
    if (cobranca) {
      setValor(String(cobranca.valor_previsto));
      setData(hojeISO());
    }
  }, [cobranca]);

  if (!cobranca) return null;

  const confirmar = async () => {
    setSalvando(true);
    try {
      await registrarPagamento({
        cobranca_id: cobranca.id,
        valor_pago: Number(valor),
        data_pagamento: data,
      });
      invalidar();
      onSucesso?.();
      onFechar();
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Erro ao registrar pagamento");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal titulo="Registrar pagamento de juros" onFechar={onFechar}>
      <p className="text-xs text-muted-foreground">
        Referência {nomeMes(cobranca.mes_referencia)} · vencimento {dataBR(cobranca.data_vencimento)}{" "}
        · previsto {brl(cobranca.valor_previsto)}
      </p>

      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Valor pago
        </span>
        <input
          type="number"
          step="0.01"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Data do pagamento
        </span>
        <input
          type="date"
          value={data}
          onChange={(e) => setData(e.target.value)}
          className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>

      <button
        onClick={confirmar}
        disabled={salvando}
        className="w-full rounded-lg bg-secondary py-2 text-xs font-medium text-secondary-foreground disabled:opacity-60"
      >
        Confirmar pagamento
      </button>
    </Modal>
  );
}
