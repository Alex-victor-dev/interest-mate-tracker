import { supabase } from "@/integrations/supabase/client";

import type { DadosExtraidos } from "./extrairDados";

/** "2.500,00" -> 2500 */
export const numeroBR = (s: string) => Number(s.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
/** "10/03/2026" -> "2026-03-10" */
export const dataISO = (s: string) => {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};
export const soDigitos = (s: string) => s.replace(/\D/g, "");

export function validar(d: DadosExtraidos): string | null {
  if (!d.nome.trim()) return "Informe o nome.";
  if (soDigitos(d.cpf).length !== 11) return "CPF deve ter 11 dígitos.";
  if (!(numeroBR(d.valor) > 0)) return "Valor inválido.";
  if (Number.isNaN(numeroBR(d.taxa || "0"))) return "Taxa inválida.";
  if (!dataISO(d.dataEmprestimo)) return "Data do empréstimo deve ser dd/mm/aaaa.";
  if (d.vencimento && !dataISO(d.vencimento)) return "Vencimento deve ser dd/mm/aaaa.";
  return null;
}

export async function buscarClientePorCpf(cpf: string) {
  const { data } = await supabase.from("clientes").select("id, nome").eq("cpf", soDigitos(cpf)).maybeSingle();
  return data;
}

/** Salva cliente (reaproveita pelo CPF), empréstimo, PDF privado e vínculo do documento. */
/** base_juros: o que consta no contrato assinado; null = não definida (cálculo atual). */
export async function salvarDocumento(d: DadosExtraidos, arquivo: File, base_juros: "valor_original" | "saldo_devedor" | null = null) {
  const erro = validar(d);
  if (erro) throw new Error(erro);
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Sessão expirada");
  const uid = u.user.id;
  const cpf = soDigitos(d.cpf);

  let cliente = await buscarClientePorCpf(cpf);
  if (!cliente) {
    const { data, error } = await supabase
      .from("clientes")
      .insert({ user_id: uid, nome: d.nome.trim(), cpf })
      .select("id, nome")
      .single();
    if (error) throw error;
    cliente = data;
  }

  const dataEmp = dataISO(d.dataEmprestimo);
  const venc = d.vencimento ? dataISO(d.vencimento) : null;
  const { data: emp, error: e2 } = await supabase
    .from("emprestimos")
    .insert({
      user_id: uid,
      cliente_id: cliente.id,
      valor_principal: numeroBR(d.valor),
      taxa_juros_mensal: numeroBR(d.taxa || "0"),
      data_emprestimo: dataEmp,
      data_vencimento: venc,
      dia_vencimento: Number((venc ?? dataEmp).slice(8, 10)),
      base_juros,
    })
    .select("id")
    .single();
  if (e2) throw e2;

  const caminho = `${uid}/${cliente.id}/${emp.id}/${Date.now()}-${arquivo.name.replace(/[^\w.-]/g, "_")}`;
  const { error: e3 } = await supabase.storage
    .from("documentos")
    .upload(caminho, arquivo, { contentType: "application/pdf" });
  if (e3) {
    await supabase.from("emprestimos").delete().eq("id", emp.id);
    throw e3;
  }

  const { error: e4 } = await supabase.from("documentos").insert({
    user_id: uid,
    cliente_id: cliente.id,
    emprestimo_id: emp.id,
    nome_arquivo: arquivo.name,
    caminho,
  });
  if (e4) throw e4;
  return { clienteNome: cliente.nome };
}
