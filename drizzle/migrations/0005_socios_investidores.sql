CREATE TABLE public.socios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  nome text NOT NULL,
  telefone text,
  convite_token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(18), 'hex'),
  socio_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX socios_socio_user_idx ON public.socios (socio_user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.socios TO authenticated;
GRANT ALL ON public.socios TO service_role;
ALTER TABLE public.socios ENABLE ROW LEVEL SECURITY;
CREATE POLICY socios_own ON public.socios FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

ALTER TABLE public.emprestimos ADD COLUMN socio_id uuid REFERENCES public.socios(id) ON DELETE SET NULL;
ALTER TABLE public.emprestimos ADD COLUMN taxa_socio numeric;
