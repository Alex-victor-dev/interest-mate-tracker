CREATE OR REPLACE FUNCTION public.validar_dono_vinculos() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'emprestimos' THEN
    IF NOT EXISTS (SELECT 1 FROM public.clientes WHERE id = NEW.cliente_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Cliente não pertence a este credor.'; END IF;
    IF NEW.socio_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.socios WHERE id = NEW.socio_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Sócio não pertence a este credor.'; END IF;
  ELSIF TG_TABLE_NAME IN ('cobrancas_juros','quitacoes') THEN
    IF NOT EXISTS (SELECT 1 FROM public.emprestimos WHERE id = NEW.emprestimo_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Empréstimo não pertence a este credor.'; END IF;
  ELSIF TG_TABLE_NAME IN ('documentos','opcoes_cliente') THEN
    IF NEW.cliente_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.clientes WHERE id = NEW.cliente_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Cliente não pertence a este credor.'; END IF;
    IF NEW.emprestimo_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.emprestimos WHERE id = NEW.emprestimo_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Empréstimo não pertence a este credor.'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER emprestimos_dono BEFORE INSERT OR UPDATE OF user_id, cliente_id, socio_id ON public.emprestimos FOR EACH ROW EXECUTE FUNCTION public.validar_dono_vinculos();
CREATE TRIGGER cobrancas_dono BEFORE INSERT OR UPDATE OF user_id, emprestimo_id ON public.cobrancas_juros FOR EACH ROW EXECUTE FUNCTION public.validar_dono_vinculos();
CREATE TRIGGER quitacoes_dono BEFORE INSERT OR UPDATE OF user_id, emprestimo_id ON public.quitacoes FOR EACH ROW EXECUTE FUNCTION public.validar_dono_vinculos();
CREATE TRIGGER documentos_dono BEFORE INSERT OR UPDATE OF user_id, cliente_id, emprestimo_id ON public.documentos FOR EACH ROW EXECUTE FUNCTION public.validar_dono_vinculos();

CREATE TABLE public.opcoes_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  cliente_id uuid REFERENCES public.clientes(id) ON DELETE CASCADE,
  emprestimo_id uuid REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  informar_pagamento_juros boolean NOT NULL DEFAULT false,
  pagamento_parcial boolean NOT NULL DEFAULT false,
  antecipacao boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((cliente_id IS NULL) <> (emprestimo_id IS NULL))
);
CREATE UNIQUE INDEX opcoes_cliente_cliente ON public.opcoes_cliente(user_id, cliente_id) WHERE cliente_id IS NOT NULL;
CREATE UNIQUE INDEX opcoes_cliente_emprestimo ON public.opcoes_cliente(user_id, emprestimo_id) WHERE emprestimo_id IS NOT NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.opcoes_cliente TO authenticated;
GRANT ALL ON public.opcoes_cliente TO service_role;
ALTER TABLE public.opcoes_cliente ENABLE ROW LEVEL SECURITY;
CREATE POLICY opcoes_own ON public.opcoes_cliente FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE TRIGGER opcoes_cliente_dono BEFORE INSERT OR UPDATE ON public.opcoes_cliente FOR EACH ROW EXECUTE FUNCTION public.validar_dono_vinculos();
CREATE TRIGGER opcoes_cliente_updated_at BEFORE UPDATE ON public.opcoes_cliente FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();