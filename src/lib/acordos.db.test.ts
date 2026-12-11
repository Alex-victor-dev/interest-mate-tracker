import { describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const method of ["select","order","eq","is","in","update","upsert"])
    chain[method] = vi.fn(() => chain);
  chain["then"] = vi.fn((resolve: (v: unknown) => unknown) => resolve({data:[],error:null}));
  return { chain, from: vi.fn(() => chain) };
});
vi.mock("@/integrations/supabase/client", () => ({supabase:{from:mock.from,auth:{getUser:vi.fn(async()=>({data:{user:{id:"owner"}}}))}}}));
import { listarCobrancas, sincronizarCobrancas } from "./db";
import { previsaoMensal, type Emprestimo } from "./finance";

const e: Emprestimo = {id:"origem",cliente_id:"cliente",valor_principal:7200,taxa_juros_mensal:20,data_emprestimo:"2026-01-01",dia_vencimento:1,status:"renegociado",data_quitacao:null,observacoes:null,renegociado_em:"2026-12-11T00:00:00Z"};
describe("contrato substituído por acordo", () => {
  it("não gera cobranças mensais antigas", async () => {
    mock.from.mockClear();
    expect(await sincronizarCobrancas([e],[],[])).toBe(false);
    expect(mock.from).not.toHaveBeenCalled();
  });
  it("não mantém previsão recorrente do contrato original", () => {
    expect(previsaoMensal([e],[],"2027-01-01").total).toBe(0);
  });
  it("filtra cobranças substituídas no leitor compartilhado", async () => {
    await listarCobrancas();
    expect(mock.chain["is"]).toHaveBeenCalledWith("substituida_acordo_id",null);
  });
});