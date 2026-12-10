ALTER TABLE public.cobrancas_juros ADD COLUMN pago_registrado_em timestamptz;
CREATE OR REPLACE FUNCTION public.desfazer_pagamento_janela() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.data_pagamento IS NOT NULL AND NEW.data_pagamento IS NULL THEN
    IF OLD.pago_registrado_em IS NULL OR OLD.pago_registrado_em < now() - interval '1 hour' THEN
      RAISE EXCEPTION 'O prazo de 1 hora para desfazer este pagamento já passou.';
    END IF;
    NEW.pago_registrado_em := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cobranca_desfazer_janela BEFORE UPDATE ON public.cobrancas_juros FOR EACH ROW EXECUTE FUNCTION public.desfazer_pagamento_janela();