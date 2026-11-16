ALTER TABLE public.pagamentos
  ADD COLUMN valor_desconto numeric NOT NULL DEFAULT 0,
  ADD COLUMN escolha_explicita boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.pagamentos.valor_total IS 'Somente dinheiro recebido; desconto nunca entra aqui';
COMMENT ON COLUMN public.pagamentos.valor_desconto IS 'Desconto concedido, registrado à parte do dinheiro recebido';
COMMENT ON COLUMN public.pagamentos.escolha_explicita IS 'Credor escolheu explicitamente antecipação/crédito neste pagamento';

DROP FUNCTION IF EXISTS public.registrar_pagamento_partes(uuid, uuid, date, jsonb, text, text);

CREATE OR REPLACE FUNCTION public.registrar_pagamento_partes(
  _emprestimo_id uuid, _cobranca_id uuid, _data date, _partes jsonb, _chave text,
  _valor_recebido numeric, _escolha_explicita boolean DEFAULT false, _observacao text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hoje date := (now() AT TIME ZONE 'America/Bahia')::date;
  e public.emprestimos;
  c public.cobrancas_juros;
  p jsonb;
  v_id uuid;
  v_dinheiro numeric := 0; v_desconto numeric := 0;
  v_juros numeric := 0; v_atraso numeric := 0; v_principal numeric := 0;
  v_juros_pagos numeric := 0; v_desc_pagos numeric := 0; v_atraso_pago numeric := 0;
  v_principal_pago numeric; v_valor numeric; v_tipo text; v_mes date; v_recebido numeric;
  v_linhas jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  IF _chave IS NULL OR length(_chave) < 8 THEN RAISE EXCEPTION 'Chave de envio inválida.'; END IF;
  SELECT id INTO v_id FROM public.pagamentos WHERE user_id = v_uid AND chave_idempotencia = _chave;
  IF FOUND THEN RETURN v_id; END IF;

  v_recebido := round(_valor_recebido, 2);
  IF v_recebido IS NULL OR v_recebido < 0 THEN RAISE EXCEPTION 'Informe o valor recebido.'; END IF;

  SELECT * INTO e FROM public.emprestimos WHERE id = _emprestimo_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Empréstimo não encontrado.'; END IF;
  IF e.status <> 'ativo' THEN RAISE EXCEPTION 'Empréstimo não está ativo.'; END IF;

  IF _data IS NULL OR _data < e.data_emprestimo THEN RAISE EXCEPTION 'Data do pagamento anterior ao empréstimo.'; END IF;
  IF _data > v_hoje THEN RAISE EXCEPTION 'Data do pagamento no futuro.'; END IF;

  IF _cobranca_id IS NOT NULL THEN
    SELECT * INTO c FROM public.cobrancas_juros WHERE id = _cobranca_id AND emprestimo_id = e.id AND user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cobrança não pertence a este empréstimo.'; END IF;
    IF c.status IN ('pago','cancelado','cancelada') OR c.data_pagamento IS NOT NULL THEN
      RAISE EXCEPTION 'Cobrança já paga ou cancelada.'; END IF;
    SELECT coalesce(sum(valor) FILTER (WHERE tipo = 'juros_periodo'),0),
           coalesce(sum(valor) FILTER (WHERE tipo = 'desconto'),0),
           coalesce(sum(valor) FILTER (WHERE tipo = 'juros_atraso'),0)
      INTO v_juros_pagos, v_desc_pagos, v_atraso_pago
      FROM public.pagamento_partes WHERE cobranca_id = c.id;
    IF v_juros_pagos + v_desc_pagos >= c.valor_previsto THEN
      RAISE EXCEPTION 'Juros desta cobrança já estão completos.'; END IF;
  END IF;
  IF jsonb_typeof(_partes) <> 'array' OR jsonb_array_length(_partes) = 0 THEN RAISE EXCEPTION 'Informe as partes do pagamento.'; END IF;

  FOR p IN SELECT * FROM jsonb_array_elements(_partes) LOOP
    v_tipo := p->>'tipo'; v_valor := round((p->>'valor')::numeric, 2); v_mes := NULL;
    IF v_valor IS NULL OR v_valor <= 0 THEN RAISE EXCEPTION 'Cada parte precisa de valor positivo.'; END IF;
    IF v_tipo IN ('juros_periodo','juros_atraso','principal','desconto') THEN
      IF _cobranca_id IS NULL THEN RAISE EXCEPTION 'Juros, principal e desconto precisam de uma cobrança.'; END IF;
      v_mes := c.mes_referencia;  -- mês sempre derivado da cobrança
    ELSIF v_tipo IN ('antecipacao','credito') THEN
      IF NOT coalesce(_escolha_explicita, false) THEN
        RAISE EXCEPTION 'Antecipação e crédito exigem escolha explícita do credor.'; END IF;
      IF v_tipo = 'antecipacao' THEN
        v_mes := (p->>'mes_referencia')::date;
        IF v_mes IS NULL OR v_mes <> date_trunc('month', v_mes)::date THEN
          RAISE EXCEPTION 'Antecipação precisa do mês escolhido.'; END IF;
        IF v_mes <= date_trunc('month', v_hoje)::date OR (_cobranca_id IS NOT NULL AND v_mes <= c.mes_referencia) THEN
          RAISE EXCEPTION 'Antecipação precisa ser para um mês futuro.'; END IF;
      END IF;
    ELSE
      RAISE EXCEPTION 'Tipo de parte inválido.';
    END IF;

    IF v_tipo = 'juros_periodo' THEN v_juros := v_juros + v_valor;
    ELSIF v_tipo = 'juros_atraso' THEN v_atraso := v_atraso + v_valor;
    ELSIF v_tipo = 'principal' THEN v_principal := v_principal + v_valor;
    END IF;
    IF v_tipo = 'desconto' THEN v_desconto := v_desconto + v_valor;
    ELSE v_dinheiro := v_dinheiro + v_valor; END IF;

    v_linhas := v_linhas || jsonb_build_object('tipo', v_tipo, 'valor', v_valor, 'mes', v_mes);
  END LOOP;

  IF v_dinheiro <> v_recebido THEN
    RAISE EXCEPTION 'Valor recebido (%) diferente da soma das partes em dinheiro (%).', v_recebido, v_dinheiro; END IF;

  IF _cobranca_id IS NOT NULL THEN
    IF v_juros_pagos + v_desc_pagos + v_juros + v_desconto > c.valor_previsto THEN
      RAISE EXCEPTION 'Juros e desconto acima do valor ainda devido na cobrança.'; END IF;
  END IF;

  IF v_atraso > 0 THEN
    IF coalesce(e.juros_diario, 0) <= 0 THEN RAISE EXCEPTION 'Este empréstimo não cobra juros por atraso.'; END IF;
    IF _data <= c.data_vencimento THEN RAISE EXCEPTION 'Pagamento não está atrasado.'; END IF;
    IF v_atraso_pago + v_atraso > round(e.juros_diario * (_data - c.data_vencimento), 2) THEN
      RAISE EXCEPTION 'Juros por atraso acima do calculado para os dias de atraso.'; END IF;
  END IF;

  IF v_principal > 0 THEN
    IF NOT e.amortizacao_habilitada OR e.base_juros IS NULL THEN
      RAISE EXCEPTION 'Amortização não está habilitada neste empréstimo.'; END IF;
    IF v_juros_pagos + v_juros < c.valor_previsto THEN
      RAISE EXCEPTION 'Para amortizar, os juros do período precisam estar pagos por inteiro.'; END IF;
    IF v_principal < 2 * c.valor_previsto THEN
      RAISE EXCEPTION 'Amortização mínima: duas vezes os juros do período.'; END IF;
    SELECT coalesce(sum(valor),0) INTO v_principal_pago FROM public.pagamento_partes
      WHERE emprestimo_id = e.id AND tipo = 'principal';
    IF v_principal_pago + v_principal >= e.valor_principal THEN
      RAISE EXCEPTION 'Amortização não quita o contrato; use a quitação.'; END IF;
  END IF;

  INSERT INTO public.pagamentos(user_id, emprestimo_id, cobranca_id, data_pagamento, valor_total, valor_desconto,
    escolha_explicita, chave_idempotencia, observacao)
  VALUES (v_uid, e.id, _cobranca_id, _data, v_recebido, v_desconto, coalesce(_escolha_explicita,false), _chave, _observacao)
  RETURNING id INTO v_id;
  INSERT INTO public.pagamento_partes(pagamento_id, user_id, emprestimo_id, cobranca_id, tipo, valor, mes_referencia)
  SELECT v_id, v_uid, e.id, _cobranca_id, x->>'tipo', (x->>'valor')::numeric, (x->>'mes')::date
  FROM jsonb_array_elements(v_linhas) x;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.estornar_pagamento(_pagamento_id uuid, _motivo text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); o public.pagamentos; v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  SELECT * INTO o FROM public.pagamentos WHERE id = _pagamento_id AND user_id = v_uid AND estorno_de IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pagamento não encontrado.'; END IF;
  SELECT id INTO v_id FROM public.pagamentos WHERE estorno_de = o.id;
  IF FOUND THEN RETURN v_id; END IF;

  IF o.cobranca_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.pagamento_partes WHERE pagamento_id = o.id AND tipo = 'juros_periodo' AND valor > 0)
     AND EXISTS (
       SELECT 1 FROM public.pagamentos a
       JOIN public.pagamento_partes ap ON ap.pagamento_id = a.id AND ap.tipo = 'principal' AND ap.valor > 0
       WHERE a.cobranca_id = o.cobranca_id AND a.user_id = v_uid AND a.estorno_de IS NULL AND a.id <> o.id
         AND a.created_at >= o.created_at
         AND NOT EXISTS (SELECT 1 FROM public.pagamentos r WHERE r.estorno_de = a.id))
  THEN
    RAISE EXCEPTION 'Estorne antes a amortização posterior desta cobrança.';
  END IF;

  INSERT INTO public.pagamentos(user_id, emprestimo_id, cobranca_id, data_pagamento, valor_total, valor_desconto,
    escolha_explicita, estorno_de, observacao)
  VALUES (v_uid, o.emprestimo_id, o.cobranca_id, (now() AT TIME ZONE 'America/Bahia')::date, -o.valor_total,
    -o.valor_desconto, o.escolha_explicita, o.id, _motivo) RETURNING id INTO v_id;
  INSERT INTO public.pagamento_partes(pagamento_id, user_id, emprestimo_id, cobranca_id, tipo, valor, mes_referencia)
  SELECT v_id, user_id, emprestimo_id, cobranca_id, tipo, -valor, mes_referencia FROM public.pagamento_partes WHERE pagamento_id = o.id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.registrar_pagamento_partes(uuid, uuid, date, jsonb, text, numeric, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.estornar_pagamento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_pagamento_partes(uuid, uuid, date, jsonb, text, numeric, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.estornar_pagamento(uuid, text) TO authenticated;