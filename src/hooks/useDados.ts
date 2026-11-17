import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { listarAmortizacoes, listarClientes, listarCobrancas, listarDocumentos, listarEmprestimos, listarPerfilCredor, sincronizarCobrancas } from "@/lib/db";

export function useClientes(ativo = true) {
  return useQuery({
    queryKey: ["clientes"],
    queryFn: listarClientes,
    enabled: ativo,
  });
}

export function useEmprestimos(ativo = true) {
  return useQuery({
    queryKey: ["emprestimos"],
    queryFn: listarEmprestimos,
    enabled: ativo,
  });
}

export function useCobrancas(ativo = true) {
  return useQuery({
    queryKey: ["cobrancas"],
    queryFn: listarCobrancas,
    enabled: ativo,
  });
}

export function useDocumentos(ativo = true) {
  return useQuery({
    queryKey: ["documentos"],
    queryFn: listarDocumentos,
    enabled: ativo,
  });
}

/** Amortizações registradas no histórico (para a base "saldo devedor"). */
export function useAmortizacoes(ativo = true) {
  return useQuery({
    queryKey: ["amortizacoes"],
    queryFn: listarAmortizacoes,
    enabled: ativo,
  });
}

/**
 * Gera as cobranças mensais que faltam e atualiza atrasos assim que os
 * dados chegam. Roda uma vez por carregamento de sessão.
 */
export function useSincronizacao(ativo: boolean) {
  const queryClient = useQueryClient();
  const emprestimos = useEmprestimos(ativo);
  const cobrancas = useCobrancas(ativo);
  const amortizacoes = useAmortizacoes(ativo);
  const rodando = useRef(false);

  useEffect(() => {
    if (!ativo || rodando.current) return;
    if (!emprestimos.data || !cobrancas.data || !amortizacoes.data) return;
    rodando.current = true;
    sincronizarCobrancas(emprestimos.data, cobrancas.data, amortizacoes.data)
      .then((mudou) => {
        if (mudou) queryClient.invalidateQueries({ queryKey: ["cobrancas"] });
      })
      .catch((erro) => console.error("Falha ao gerar cobranças:", erro))
      .finally(() => {
        rodando.current = false;
      });
  }, [ativo, emprestimos.data, cobrancas.data, amortizacoes.data, queryClient]);
}

export function useInvalidarTudo() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ["clientes"] });
    queryClient.invalidateQueries({ queryKey: ["emprestimos"] });
    queryClient.invalidateQueries({ queryKey: ["cobrancas"] });
    queryClient.invalidateQueries({ queryKey: ["documentos"] });
    queryClient.invalidateQueries({ queryKey: ["amortizacoes"] });
    queryClient.invalidateQueries({ queryKey: ["historico-amortizacao"] });
  };
}

/** Perfil de quem empresta (chave Pix, taxa padrão). */
export function usePerfilCredor(ativo = true) {
  return useQuery({
    queryKey: ["perfil-credor"],
    queryFn: listarPerfilCredor,
    enabled: ativo,
  });
}
