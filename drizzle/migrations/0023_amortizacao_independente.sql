ALTER TABLE public.emprestimos ADD COLUMN amortizacao_modo text NOT NULL DEFAULT 'junto_juros' CHECK (amortizacao_modo IN ('junto_juros','independente'));
ALTER TABLE public.comprovantes_pagamento ALTER COLUMN cobranca_id DROP NOT NULL;
ALTER TABLE public.comprovantes_pagamento ADD CONSTRAINT comprovante_avulso_so_principal CHECK (cobranca_id IS NOT NULL OR (valor_juros = 0 AND valor_amortizacao > 0));
CREATE UNIQUE INDEX comprovantes_um_avulso_aguardando ON public.comprovantes_pagamento(emprestimo_id) WHERE status = 'aguardando' AND cobranca_id IS NULL;

CREATE OR REPLACE FUNCTION public.comprovante_mesmo_dono()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.cobranca_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.emprestimos e WHERE e.id = NEW.emprestimo_id AND e.cliente_id = NEW.cliente_id AND e.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Empréstimo não pertence a este cliente.';
    END IF;
  ELSIF NOT EXISTS (SELECT 1 FROM public.cobrancas_juros c JOIN public.emprestimos e ON e.id = c.emprestimo_id
                 WHERE c.id = NEW.cobranca_id AND e.id = NEW.emprestimo_id AND e.cliente_id = NEW.cliente_id
                   AND e.user_id = NEW.user_id AND c.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Cobrança não pertence a este cliente.';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.confirmar_amortizacao_avulsa(k public.comprovantes_pagamento)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE e public.emprestimos; v_pid uuid; v_pago numeric; v_min numeric; v_chave text := 'comprovante:' || k.id::text;
BEGIN
  SELECT id INTO v_pid FROM public.pagamentos WHERE user_id = k.user_id AND chave_idempotencia = v_chave;
  IF FOUND THEN RETURN v_pid; END IF;
  SELECT * INTO e FROM public.emprestimos WHERE id = k.emprestimo_id AND user_id = k.user_id FOR UPDATE;
  IF e.status <> 'ativo' THEN RAISE EXCEPTION 'Empréstimo não está ativo.'; END IF;
  IF NOT e.amortizacao_habilitada OR e.amortizacao_modo <> 'independente' OR e.base_juros IS NULL THEN
    RAISE EXCEPTION 'Amortização independente não está liberada neste empréstimo.'; END IF;
  v_min := public.minimo_amortizacao(e.id, round(e.valor_principal * e.taxa_juros_mensal / 100, 2));
  IF k.valor_amortizacao < v_min THEN RAISE EXCEPTION 'Amortização abaixo do mínimo definido para este empréstimo.'; END IF;
  SELECT coalesce(sum(valor),0) INTO v_pago FROM public.pagamento_partes WHERE emprestimo_id = e.id AND tipo = 'principal';
  IF v_pago + k.valor_amortizacao >= e.valor_principal THEN RAISE EXCEPTION 'Amortização não quita o contrato; use a quitação.'; END IF;
  INSERT INTO public.pagamentos(user_id, emprestimo_id, cobranca_id, data_pagamento, valor_total, chave_idempotencia, observacao)
  VALUES (k.user_id, e.id, NULL, k.data_pagamento, k.valor_amortizacao, v_chave, 'Amortização independente enviada pelo cliente (' || k.forma || ')')
  RETURNING id INTO v_pid;
  INSERT INTO public.pagamento_partes(pagamento_id, user_id, emprestimo_id, cobranca_id, tipo, valor, mes_referencia)
  VALUES (v_pid, k.user_id, e.id, NULL, 'principal', k.valor_amortizacao, date_trunc('month', k.data_pagamento)::date);
  RETURN v_pid;
END $$;
REVOKE ALL ON FUNCTION public.confirmar_amortizacao_avulsa(public.comprovantes_pagamento) FROM PUBLIC, anon, authenticated;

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
  IF k.cobranca_id IS NULL THEN
    v_pid := public.confirmar_amortizacao_avulsa(k);
    UPDATE public.comprovantes_pagamento SET status = 'confirmado', pagamento_id = v_pid, revisado_em = now() WHERE id = k.id;
    RETURN v_pid;
  END IF;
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
    UPDATE public.cobrancas_juros SET valor_pago = c.valor_previsto + v_atraso, data_pagamento = k.data_pagamento, status = 'pago' WHERE id = c.id;
  END IF;
  UPDATE public.comprovantes_pagamento SET status = 'confirmado', pagamento_id = v_pid, revisado_em = now() WHERE id = k.id;
  RETURN v_pid;
END $$;