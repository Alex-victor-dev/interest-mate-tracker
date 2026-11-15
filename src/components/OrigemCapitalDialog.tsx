import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { criarSocio, listarSocios } from "@/lib/db";
import { brl } from "@/lib/finance";
import { salvarOrigemCapital, type LinhaSocio } from "@/lib/socio.functions";

export function OrigemCapitalDialog({ linha, fechar }: { linha: LinhaSocio; fechar: () => void }) {
  const qc = useQueryClient();
  const salvar = useServerFn(salvarOrigemCapital);
  const socios = useQuery({ queryKey: ["socios"], queryFn: listarSocios });
  const [id, setId] = useState(linha.origem_socio_id ?? "");
  const [taxa, setTaxa] = useState(String(linha.origem_taxa));
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [novo, setNovo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const numero = Number(taxa.replace(",", "."));
  const campo = "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
  return <Dialog open onOpenChange={(open) => { if (!open && !ocupado) fechar(); }}>
    <DialogContent className="max-w-md">
      <DialogHeader><DialogTitle>Origem do capital</DialogTitle></DialogHeader>
      <p className="text-sm font-semibold">{linha.cliente} · {brl(linha.valor)}</p>
      {novo ? <form className="space-y-3" onSubmit={async (ev) => {
        ev.preventDefault(); setOcupado(true);
        try { await criarSocio({ nome: nome.trim(), telefone }); await socios.refetch(); setNovo(false); toast.success("Sócio cadastrado. Selecione ele abaixo."); }
        catch { toast.error("Não foi possível cadastrar o sócio."); } finally { setOcupado(false); }
      }}>
        <label className="block text-xs">Nome do seu sócio<input required minLength={2} className={campo} value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label className="block text-xs">WhatsApp (opcional)<input className={campo} value={telefone} onChange={(e) => setTelefone(e.target.value)} /></label>
        <Button type="submit" disabled={ocupado}>Cadastrar sócio</Button>
        <Button type="button" variant="ghost" disabled={ocupado} onClick={() => setNovo(false)}>Voltar</Button>
      </form> : <form className="space-y-4" onSubmit={async (ev) => {
        ev.preventDefault(); setOcupado(true);
        try { await salvar({ data: { emprestimo_id: linha.id, socio_id: id || null, taxa_socio: id ? numero : 0 } }); await qc.invalidateQueries({ queryKey: ["painel-socio"] }); toast.success("Origem do capital atualizada."); fechar(); }
        catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível salvar."); } finally { setOcupado(false); }
      }}>
        <label className="block text-xs">De quem é o capital?
          <select className={campo} value={id} onChange={(e) => setId(e.target.value)} disabled={socios.isLoading || socios.isError}>
            <option value="">Meu capital</option>
            {(socios.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" size="sm" onClick={() => setNovo(true)}>Cadastrar meu sócio</Button>
        {id && <label className="block text-xs">Taxa do seu sócio (% ao mês sobre o capital)<input required type="number" min={0} max={linha.taxa_socio} step="0.01" className={campo} value={taxa} onChange={(e) => setTaxa(e.target.value)} /></label>}
        <p className="text-xs text-muted-foreground">Taxa recebida: {linha.taxa_socio}% · {brl(linha.juros_socio_mes)} por mês</p>
        {id && Number.isFinite(numero) && numero >= 0 && numero <= linha.taxa_socio && <p className="text-sm">Seu sócio: {brl(Math.round(linha.valor * numero) / 100)} · Você: {brl(linha.juros_socio_mes - Math.round(linha.valor * numero) / 100)}</p>}
        {socios.isError && <p className="text-xs text-destructive">Não foi possível carregar seus sócios.</p>}
        <Button type="submit" className="w-full" disabled={ocupado || socios.isError || socios.isLoading}>Salvar divisão</Button>
      </form>}
    </DialogContent>
  </Dialog>;
}