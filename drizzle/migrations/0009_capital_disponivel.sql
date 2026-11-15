CREATE TABLE public.capital_disponivel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  socio_id uuid NOT NULL REFERENCES public.socios(id) ON DELETE CASCADE,
  credor_user_id uuid NOT NULL,
  socio_user_id uuid NOT NULL,
  valor numeric NOT NULL CHECK (valor > 0 AND valor <= 10000000),
  data_disponivel date NOT NULL,
  observacao text CHECK (char_length(observacao) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.capital_disponivel TO authenticated;
GRANT ALL ON public.capital_disponivel TO service_role;
ALTER TABLE public.capital_disponivel ENABLE ROW LEVEL SECURITY;
CREATE POLICY cap_ler ON public.capital_disponivel FOR SELECT TO authenticated
  USING (socio_user_id = auth.uid() OR credor_user_id = auth.uid());
CREATE POLICY cap_inserir ON public.capital_disponivel FOR INSERT TO authenticated
  WITH CHECK (socio_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.socios s WHERE s.id = socio_id AND s.socio_user_id = auth.uid() AND s.user_id = credor_user_id));
CREATE POLICY cap_apagar ON public.capital_disponivel FOR DELETE TO authenticated
  USING (socio_user_id = auth.uid() OR credor_user_id = auth.uid());