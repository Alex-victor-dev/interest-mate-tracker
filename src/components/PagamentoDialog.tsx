import { useState } from "react";
import { toast } from "sonner";

import { Modal } from "@/components/Modal";
import { registrarPagamento } from "@/lib/db";
import { aplicarAbatimento, blocosDeAtraso, brl, descontoAntecipacao, diasDeAtraso, hojeISO, valorComAtraso, type Cliente, type Cobranca } from "@/lib/finance";

export function PagamentoDialog({
  cobranca,
  nomeCliente,
  onFechar,
  onSalvo,
  jurosDiario = 0,
  cadaDias = 1,
  cliente,
}: {
  cliente?: Cliente | undefined;
  jurosDiario?: number;
  cadaDias?: number;
  cobranca: Cobranca;
  nomeCliente: string;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const jaPago = cobranca.valor_pago ?? 0;
  const devidoHoje = valorComAtraso(cobranca, jurosDiario, hojeISO(), cadaDias);
  const [aplicarDesconto, setAplicarDesconto] = useState(false);
  const [valor, setValor] = useState(String(Math.max(0, Math.round((devidoHoje - jaPago) * 100) / 100)).replace(".", ","));
  const [data, setData] = useState(hojeISO());
  const [salvando, setSalvando] = useState(false);
  const descontoDisponivel = descontoAntecipacao(cliente, cobranca, data);
  const desconto = aplicarDesconto ? descontoDisponivel : 0;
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
      const r = aplicarAbatimento(jaPago, numero, valorComAtraso(cobranca, jurosDiario, data, cadaDias) - desconto);
      if (aplicarDesconto && (!descontoDisponivel || !r.quitada)) throw new Error("O desconto exige antecedência mínima e pagamento completo do valor com desconto.");
      await registrarPagamento({ cobranca_id: cobranca.id, valor_pago: r.total, data_pagamento: data, ja_pago: jaPago, aplicar_desconto: aplicarDesconto });
      toast.success(r.quitada ? "Cobrança quitada" : `Abatimento registrado — falta ${brl(r.falta)}`);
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
      {jaPago > 0 && (
        <p className="rounded-lg bg-muted px-3 py-2 text-xs">
          Já pago: <b>{brl(jaPago)}</b> · Falta: <b className="text-destructive">{brl(Math.max(0, devidoHoje - jaPago))}</b>
        </p>
      )}
      {cliente?.antecipacao_ativa && (
        <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
          <p>Desconto: {brl(cliente.antecipacao_desconto ?? 5)} · mínimo {cliente.antecipacao_dias ?? 7} dias antes.</p>
          {descontoDisponivel > 0 ? <label className="flex items-center gap-2"><input type="checkbox" checked={aplicarDesconto} onChange={(e) => { setAplicarDesconto(e.target.checked); setValor(String(Math.max(0, Math.round((valorComAtraso(cobranca, jurosDiario, data, cadaDias) - jaPago - (e.target.checked ? descontoDisponivel : 0)) * 100) / 100)).replace(".", ",")); }} /> Aplicar desconto de antecipação</label> : <p>Desconto indisponível nesta data ou neste valor de cobrança.</p>}
          <p>A receber: <b>{brl(Math.max(0, valorComAtraso(cobranca, jurosDiario, data, cadaDias) - jaPago - desconto))}</b>. Desconto não conta como dinheiro recebido.</p>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">Valor menor que o devido fica como abatimento e a cobrança continua em aberto.</p>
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
          onChange={(e) => { setData(e.target.value); setAplicarDesconto(false); }}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
        />
      </label>
      <button
        disabled={salvando}
        onClick={salvar}
        className="w-full rounded-lg bg-primary py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
      >
        {salvando ? "Salvando…" : "Registrar pagamento / abater"}
      </button>
    </Modal>
  );
}
