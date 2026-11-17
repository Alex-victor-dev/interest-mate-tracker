CREATE TABLE public.comprovantes_pagamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id),
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id),
  cobranca_id uuid NOT NULL REFERENCES public.cobrancas_juros(id),
  valor_juros numeric NOT NULL DEFAULT 0 CHECK (valor_juros >= 0),
  valor_amortizacao numeric NOT NULL DEFAULT 0 CHECK (valor_amortizacao >= 0),
  data_pagamento date NOT NULL,
  forma text NOT NULL CHECK (forma IN ('pix','transferencia','dinheiro','boleto','outro')),
  caminho text NOT NULL,
  nome_arquivo text NOT NULL,
  status text NOT NULL DEFAULT 'aguardando' CHECK (status IN ('aguardando','confirmado','recusado')),
  motivo_recusa text,
  pagamento_id uuid REFERENCES public.pagamentos(id),
  revisado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valor_juros + valor_amortizacao > 0)
);
CREATE UNIQUE INDEX comprovantes_um_aguardando_por_cobranca ON public.comprovantes_pagamento(cobranca_id) WHERE status = 'aguardando';
CREATE UNIQUE INDEX comprovantes_pagamento_unico ON public.comprovantes_pagamento(pagamento_id) WHERE pagamento_id IS NOT NULL;

GRANT SELECT ON public.comprovantes_pagamento TO authenticated;
GRANT ALL ON public.comprovantes_pagamento TO service_role;
ALTER TABLE public.comprovantes_pagamento ENABLE ROW LEVEL SECURITY;
CREATE POLICY comprovantes_credor_le ON public.comprovantes_pagamento FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.comprovante_mesmo_dono()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.cobrancas_juros c JOIN public.emprestimos e ON e.id = c.emprestimo_id
                 WHERE c.id = NEW.cobranca_id AND e.id = NEW.emprestimo_id AND e.cliente_id = NEW.cliente_id
                   AND e.user_id = NEW.user_id AND c.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Cobrança não pertence a este cliente.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER comprovantes_dono BEFORE INSERT OR UPDATE OF user_id, cliente_id, emprestimo_id, cobranca_id
  ON public.comprovantes_pagamento FOR EACH ROW EXECUTE FUNCTION public.comprovante_mesmo_dono();

CREATE OR REPLACE FUNCTION public.confirmar_comprovante(_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_uid uuid := auth.uid(); k public.comprovantes_pagamento; c public.cobrancas_juros;
  v_partes jsonb := '[]'::jsonb; v_pid uuid; v_juros numeric; v_atraso numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  SELECT * INTO k FROM public.comprovantes_pagamento WHERE id = _id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comprovante não encontrado.'; END IF;
  IF k.status = 'confirmado' THEN RETURN k.pagamento_id; END IF;
  IF k.status <> 'aguardando' THEN RAISE EXCEPTION 'Comprovante já foi recusado.'; END IF;
  IF k.valor_juros > 0 THEN v_partes := v_partes || jsonb_build_object('tipo','juros_periodo','valor',k.valor_juros); END IF;
  IF k.valor_amortizacao > 0 THEN v_partes := v_partes || jsonb_build_object('tipo','principal','valor',k.valor_amortizacao); END IF;

  v_pid := public.registrar_pagamento_partes(k.emprestimo_id, k.cobranca_id, k.data_pagamento, v_partes,
    'comprovante:' || k.id::text, k.valor_juros + k.valor_amortizacao, false,
    'Comprovante enviado pelo cliente (' || k.forma || ')');

  SELECT * INTO c FROM public.cobrancas_juros WHERE id = k.cobranca_id FOR UPDATE;
  SELECT coalesce(sum(valor) FILTER (WHERE tipo IN ('juros_periodo','desconto')),0),
         coalesce(sum(valor) FILTER (WHERE tipo = 'juros_atraso'),0)
    INTO v_juros, v_atraso FROM public.pagamento_partes WHERE cobranca_id = c.id;
  IF v_juros >= c.valor_previsto AND c.data_pagamento IS NULL THEN
    UPDATE public.cobrancas_juros SET valor_pago = c.valor_previsto + v_atraso, data_pagamento = k.data_pagamento, status = 'pago'
     WHERE id = c.id;
  END IF;

  UPDATE public.comprovantes_pagamento SET status = 'confirmado', pagamento_id = v_pid, revisado_em = now() WHERE id = k.id;
  RETURN v_pid;
END $$;

CREATE OR REPLACE FUNCTION public.recusar_comprovante(_id uuid, _motivo text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  UPDATE public.comprovantes_pagamento SET status = 'recusado', motivo_recusa = nullif(left(trim(coalesce(_motivo,'')), 500), ''), revisado_em = now()
   WHERE id = _id AND user_id = auth.uid() AND status = 'aguardando';
  IF NOT FOUND THEN RAISE EXCEPTION 'Comprovante não está aguardando revisão.'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.confirmar_comprovante(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.recusar_comprovante(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_comprovante(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.recusar_comprovante(uuid, text) TO authenticated;