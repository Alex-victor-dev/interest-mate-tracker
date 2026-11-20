ALTER TABLE public.solicitacoes ADD COLUMN indicador_cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL;
ALTER TABLE public.emprestimos ADD COLUMN indicador_cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL;
ALTER TABLE public.emprestimos ADD COLUMN bonus_indicacao_pago_em timestamptz;
CREATE OR REPLACE FUNCTION public.indicador_mesmo_dono() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.indicador_cliente_id IS NOT NULL THEN
    IF NEW.indicador_cliente_id = NEW.cliente_id THEN RAISE EXCEPTION 'Cliente não pode indicar a si mesmo.'; END IF;
    IF NOT EXISTS (SELECT 1 FROM clientes WHERE id = NEW.indicador_cliente_id AND user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Indicador inválido.'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER emprestimos_indicador_dono BEFORE INSERT OR UPDATE OF indicador_cliente_id ON public.emprestimos FOR EACH ROW EXECUTE FUNCTION public.indicador_mesmo_dono();