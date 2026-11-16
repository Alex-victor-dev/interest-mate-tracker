ALTER TABLE public.emprestimos
  ADD COLUMN base_juros text CHECK (base_juros IN ('valor_original','saldo_devedor')),
  ADD COLUMN tipo_participacao_socio text CHECK (tipo_participacao_socio IN ('principal_original','saldo_devedor','juros_periodo')),
  ADD COLUMN amortizacao_habilitada boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.emprestimos.base_juros IS 'NULL = não definido; nenhum cálculo usa ainda';
COMMENT ON COLUMN public.emprestimos.tipo_participacao_socio IS 'NULL = acordo do sócio ainda não confirmado; taxa_socio não é convertida';

ALTER TABLE public.socio_capital_origem
  ADD COLUMN tipo_participacao text CHECK (tipo_participacao IN ('principal_original','saldo_devedor','juros_periodo'));

CREATE TABLE public.pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  cobranca_id uuid REFERENCES public.cobrancas_juros(id) ON DELETE SET NULL,
  data_pagamento date NOT NULL,
  valor_total numeric NOT NULL,
  estorno_de uuid UNIQUE REFERENCES public.pagamentos(id),
  chave_idempotencia text,
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, chave_idempotencia)
);
GRANT SELECT ON public.pagamentos TO authenticated;
GRANT ALL ON public.pagamentos TO service_role;
ALTER TABLE public.pagamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY pagamentos_own_read ON public.pagamentos FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE public.pagamento_partes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pagamento_id uuid NOT NULL REFERENCES public.pagamentos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  cobranca_id uuid REFERENCES public.cobrancas_juros(id) ON DELETE SET NULL,
  tipo text NOT NULL CHECK (tipo IN ('juros_periodo','juros_atraso','principal','desconto','antecipacao','credito')),
  valor numeric NOT NULL CHECK (valor <> 0),
  mes_referencia date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pagamento_partes_emp ON public.pagamento_partes(emprestimo_id);
CREATE INDEX pagamento_partes_cob ON public.pagamento_partes(cobranca_id);
GRANT SELECT ON public.pagamento_partes TO authenticated;
GRANT ALL ON public.pagamento_partes TO service_role;
ALTER TABLE public.pagamento_partes ENABLE ROW LEVEL SECURITY;
CREATE POLICY partes_own_read ON public.pagamento_partes FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.registrar_pagamento_partes(
  _emprestimo_id uuid, _cobranca_id uuid, _data date, _partes jsonb, _chave text, _observacao text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  e public.emprestimos;
  c public.cobrancas_juros;
  p jsonb;
  v_id uuid;
  v_total numeric := 0;
  v_juros numeric := 0; v_atraso numeric := 0; v_principal numeric := 0;
  v_juros_pagos numeric; v_principal_pago numeric; v_valor numeric; v_tipo text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Faça login.'; END IF;
  IF _chave IS NULL OR length(_chave) < 8 THEN RAISE EXCEPTION 'Chave de envio inválida.'; END IF;
  SELECT id INTO v_id FROM public.pagamentos WHERE user_id = v_uid AND chave_idempotencia = _chave;
  IF FOUND THEN RETURN v_id; END IF;

  SELECT * INTO e FROM public.emprestimos WHERE id = _emprestimo_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Empréstimo não encontrado.'; END IF;
  IF e.status <> 'ativo' THEN RAISE EXCEPTION 'Empréstimo não está ativo.'; END IF;
  IF _cobranca_id IS NOT NULL THEN
    SELECT * INTO c FROM public.cobrancas_juros WHERE id = _cobranca_id AND emprestimo_id = e.id AND user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cobrança não pertence a este empréstimo.'; END IF;
  END IF;
  IF jsonb_typeof(_partes) <> 'array' OR jsonb_array_length(_partes) = 0 THEN RAISE EXCEPTION 'Informe as partes do pagamento.'; END IF;

  FOR p IN SELECT * FROM jsonb_array_elements(_partes) LOOP
    v_tipo := p->>'tipo'; v_valor := round((p->>'valor')::numeric, 2);
    IF v_valor IS NULL OR v_valor <= 0 THEN RAISE EXCEPTION 'Cada parte precisa de valor positivo.'; END IF;
    IF v_tipo IN ('juros_periodo','juros_atraso','principal') AND _cobranca_id IS NULL THEN
      RAISE EXCEPTION 'Juros e principal precisam de uma cobrança.'; END IF;
    IF v_tipo = 'antecipacao' AND (p->>'mes_referencia') IS NULL THEN
      RAISE EXCEPTION 'Antecipação precisa do mês escolhido.'; END IF;
    IF v_tipo = 'juros_periodo' THEN v_juros := v_juros + v_valor;
    ELSIF v_tipo = 'juros_atraso' THEN v_atraso := v_atraso + v_valor;
    ELSIF v_tipo = 'principal' THEN v_principal := v_principal + v_valor;
    ELSIF v_tipo NOT IN ('desconto','antecipacao','credito') THEN RAISE EXCEPTION 'Tipo de parte inválido.'; END IF;
    v_total := v_total + v_valor;
  END LOOP;

  IF _cobranca_id IS NOT NULL THEN
    SELECT coalesce(sum(valor),0) INTO v_juros_pagos FROM public.pagamento_partes
      WHERE cobranca_id = c.id AND tipo = 'juros_periodo';
    IF v_juros_pagos + v_juros > c.valor_previsto THEN
      RAISE EXCEPTION 'Juros do período acima do previsto; o excedente precisa de escolha explícita.'; END IF;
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

  INSERT INTO public.pagamentos(user_id, emprestimo_id, cobranca_id, data_pagamento, valor_total, chave_idempotencia, observacao)
  VALUES (v_uid, e.id, _cobranca_id, _data, v_total, _chave, _observacao) RETURNING id INTO v_id;
  INSERT INTO public.pagamento_partes(pagamento_id, user_id, emprestimo_id, cobranca_id, tipo, valor, mes_referencia)
  SELECT v_id, v_uid, e.id, _cobranca_id, x->>'tipo', round((x->>'valor')::numeric, 2), (x->>'mes_referencia')::date
  FROM jsonb_array_elements(_partes) x;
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
  INSERT INTO public.pagamentos(user_id, emprestimo_id, cobranca_id, data_pagamento, valor_total, estorno_de, observacao)
  VALUES (v_uid, o.emprestimo_id, o.cobranca_id, current_date, -o.valor_total, o.id, _motivo) RETURNING id INTO v_id;
  INSERT INTO public.pagamento_partes(pagamento_id, user_id, emprestimo_id, cobranca_id, tipo, valor, mes_referencia)
  SELECT v_id, user_id, emprestimo_id, cobranca_id, tipo, -valor, mes_referencia FROM public.pagamento_partes WHERE pagamento_id = o.id;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.registrar_pagamento_partes(uuid, uuid, date, jsonb, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.estornar_pagamento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_pagamento_partes(uuid, uuid, date, jsonb, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.estornar_pagamento(uuid, text) TO authenticated;