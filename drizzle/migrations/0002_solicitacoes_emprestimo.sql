CREATE TABLE public.solicitacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  nome text NOT NULL,
  telefone text NOT NULL,
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  status text NOT NULL DEFAULT 'nova' CHECK (status IN ('nova','atendida','recusada')),
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX solicitacoes_user_idx ON public.solicitacoes (user_id, created_at DESC);
GRANT SELECT, UPDATE, DELETE ON public.solicitacoes TO authenticated;
GRANT ALL ON public.solicitacoes TO service_role;
ALTER TABLE public.solicitacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "credor le" ON public.solicitacoes FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "credor atualiza" ON public.solicitacoes FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "credor apaga" ON public.solicitacoes FOR DELETE TO authenticated USING (user_id = auth.uid());