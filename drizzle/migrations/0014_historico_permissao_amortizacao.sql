CREATE TABLE public.amortizacao_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  alterado_por uuid,
  anterior boolean NOT NULL,
  novo boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.amortizacao_historico TO authenticated;
GRANT ALL ON public.amortizacao_historico TO service_role;
ALTER TABLE public.amortizacao_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY amort_hist_ler ON public.amortizacao_historico FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.registrar_mudanca_amortizacao() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.amortizacao_habilitada IS DISTINCT FROM OLD.amortizacao_habilitada THEN
    INSERT INTO public.amortizacao_historico(user_id, emprestimo_id, alterado_por, anterior, novo)
    VALUES (NEW.user_id, NEW.id, auth.uid(), OLD.amortizacao_habilitada, NEW.amortizacao_habilitada);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER emprestimos_historico_amortizacao AFTER UPDATE OF amortizacao_habilitada ON public.emprestimos
FOR EACH ROW EXECUTE FUNCTION public.registrar_mudanca_amortizacao();

DO $do$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.registrar_pagamento_partes(uuid,uuid,date,jsonb,text,numeric,boolean,text)'::regprocedure);
  IF position('IF NOT e.amortizacao_habilitada OR e.base_juros IS NULL THEN' in d) = 0 THEN
    RAISE EXCEPTION 'Trecho esperado não encontrado em registrar_pagamento_partes';
  END IF;
  d := replace(d, 'IF NOT e.amortizacao_habilitada OR e.base_juros IS NULL THEN', 'IF NOT e.amortizacao_habilitada THEN');
  EXECUTE d;
END $do$;