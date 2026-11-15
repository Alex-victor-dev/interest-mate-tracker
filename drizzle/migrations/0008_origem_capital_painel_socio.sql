CREATE TABLE public.socio_capital_origem (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
 socio_id uuid NOT NULL REFERENCES public.socios(id) ON DELETE CASCADE,
 taxa_socio numeric NOT NULL CHECK (taxa_socio >= 0),
 UNIQUE(user_id, emprestimo_id)
);
GRANT SELECT ON public.socio_capital_origem TO authenticated;
GRANT ALL ON public.socio_capital_origem TO service_role;
ALTER TABLE public.socio_capital_origem ENABLE ROW LEVEL SECURITY;
CREATE POLICY origem_own_read ON public.socio_capital_origem FOR SELECT TO authenticated USING (user_id = auth.uid());