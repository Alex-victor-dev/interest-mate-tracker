ALTER TABLE public.emprestimos
  ADD COLUMN amortizacao_minimo_tipo text CHECK (amortizacao_minimo_tipo IN ('percentual_juros','valor')),
  ADD COLUMN amortizacao_minimo numeric CHECK (amortizacao_minimo IS NULL OR amortizacao_minimo > 0);

CREATE OR REPLACE FUNCTION public.minimo_amortizacao(_emprestimo uuid, _previsto numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN e.amortizacao_minimo_tipo = 'valor' AND e.amortizacao_minimo IS NOT NULL THEN e.amortizacao_minimo
    WHEN e.amortizacao_minimo_tipo = 'percentual_juros' AND e.amortizacao_minimo IS NOT NULL THEN round(_previsto * e.amortizacao_minimo / 100, 2)
    ELSE 2 * _previsto END
  FROM public.emprestimos e WHERE e.id = _emprestimo
$$;
REVOKE ALL ON FUNCTION public.minimo_amortizacao(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minimo_amortizacao(uuid, numeric) TO authenticated;

DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'registrar_pagamento_partes' LIMIT 1;
  d := replace(d, 'v_principal < 2 * c.valor_previsto', 'v_principal < public.minimo_amortizacao(e.id, c.valor_previsto)');
  d := replace(d, 'Amortização mínima: duas vezes os juros do período.', 'Amortização abaixo do mínimo definido para este empréstimo.');
  IF position('minimo_amortizacao' in d) = 0 THEN RAISE EXCEPTION 'Não foi possível ajustar a regra de amortização.'; END IF;
  EXECUTE d;
END $$;