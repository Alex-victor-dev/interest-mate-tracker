import { supabase } from "@/integrations/supabase/client";

/** Cria um repasse: dinheiro entregue a um intermediário que paga juros mensais. */
export const criarRepasse = async (input: {
  cliente_id?: string | null;
  intermediario: string;
  telefone: string;
  cliente_final: string;
  valor: number;
  taxa: number;
  data: string;
  dia: number;
  socio_id: string | null;
  taxa_socio: number | null;
  /** null = não definida no contrato (cálculo atual). */
  base_juros: "valor_original" | "saldo_devedor" | null;
}) => {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Sessão expirada");
  const nome = input.intermediario.trim();
  let clienteId: string | undefined;
  if (input.cliente_id) {
    const { data: selecionado, error } = await supabase.from("clientes").select("id").eq("id", input.cliente_id).maybeSingle();
    if (error) throw error;
    if (!selecionado) throw new Error("Cliente selecionado não encontrado.");
    clienteId = selecionado.id;
  } else {
    const { data: achado } = await supabase.from("clientes").select("id").ilike("nome", nome).limit(1).maybeSingle();
    clienteId = achado?.id;
  }
  if (!clienteId) {
    const { data: novo, error } = await supabase
      .from("clientes")
      .insert({ user_id: u.user.id, nome, telefone: input.telefone || null, observacoes: "Intermediário (repasse)" })
      .select("id")
      .single();
    if (error) throw error;
    clienteId = novo.id;
  }
  const { error } = await supabase.from("emprestimos").insert({
    user_id: u.user.id,
    cliente_id: clienteId,
    valor_principal: input.valor,
    taxa_juros_mensal: input.taxa,
    data_emprestimo: input.data,
    dia_vencimento: input.dia,
    repasse: true,
    cliente_final: input.cliente_final.trim() || null,
    socio_id: input.socio_id,
    taxa_socio: input.socio_id ? input.taxa_socio : null,
    base_juros: input.base_juros,
  });
  if (error) throw error;
};

export const listarRepasses = async () => {
  const { data, error } = await supabase.from("emprestimos").select("id, cliente_final").eq("repasse", true);
  if (error) throw error;
  return data ?? [];
};
