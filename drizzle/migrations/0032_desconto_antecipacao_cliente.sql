ALTER TABLE public.clientes ADD COLUMN antecipacao_ativa boolean NOT NULL DEFAULT false, ADD COLUMN antecipacao_dias integer NOT NULL DEFAULT 7 CHECK (antecipacao_dias BETWEEN 2 AND 365), ADD COLUMN antecipacao_desconto numeric(12,2) NOT NULL DEFAULT 5 CHECK (antecipacao_desconto >= 0 AND antecipacao_desconto < 100000000);
ALTER TABLE public.cobrancas_juros ADD COLUMN desconto_antecipacao numeric(12,2) NOT NULL DEFAULT 0 CHECK (desconto_antecipacao >= 0);
CREATE FUNCTION public.validar_desconto_antecipacao() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE c public.clientes; e public.emprestimos;
BEGIN
 IF OLD.data_pagamento IS NOT NULL AND NEW.data_pagamento IS NULL THEN NEW.desconto_antecipacao := 0; END IF;
 IF NEW.desconto_antecipacao > 0 AND (NEW.desconto_antecipacao IS DISTINCT FROM OLD.desconto_antecipacao OR NEW.data_pagamento IS DISTINCT FROM OLD.data_pagamento OR NEW.valor_pago IS DISTINCT FROM OLD.valor_pago) THEN
 SELECT * INTO e FROM public.emprestimos WHERE id = NEW.emprestimo_id;
 SELECT * INTO c FROM public.clientes WHERE id = e.cliente_id AND user_id = NEW.user_id;
 IF NOT COALESCE(c.antecipacao_ativa,false) OR NEW.data_pagamento IS NULL OR NEW.data_pagamento > (now() AT TIME ZONE 'America/Sao_Paulo')::date OR NEW.data_vencimento - NEW.data_pagamento < c.antecipacao_dias OR NEW.desconto_antecipacao <> c.antecipacao_desconto OR NEW.desconto_antecipacao >= NEW.valor_previsto OR COALESCE(NEW.valor_pago,0) + NEW.desconto_antecipacao < NEW.valor_previsto THEN
 RAISE EXCEPTION 'Desconto inválido: confira a antecedência, o valor configurado e a quitação.'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validar_desconto_antecipacao BEFORE UPDATE ON public.cobrancas_juros FOR EACH ROW EXECUTE FUNCTION public.validar_desconto_antecipacao();
CREATE FUNCTION public.registrar_juros_com_antecipacao(_cobranca uuid, _valor numeric, _ja_pago numeric, _data date, _aplicar_desconto boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cb public.cobrancas_juros; e public.emprestimos; cli public.clientes; desconto numeric := 0; devido numeric; quitada boolean;
BEGIN
 SELECT * INTO cb FROM public.cobrancas_juros WHERE id = _cobranca AND user_id = auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cobrança não encontrada.'; END IF;
 IF cb.data_pagamento IS NOT NULL OR cb.substituida_acordo_id IS NOT NULL THEN RAISE EXCEPTION 'Cobrança já quitada ou renegociada.'; END IF;
 IF _valor IS NULL OR _valor::text IN ('NaN','Infinity','-Infinity') OR _valor <= COALESCE(cb.valor_pago,0) OR _valor <> round(_valor,2) OR _ja_pago IS DISTINCT FROM COALESCE(cb.valor_pago,0) THEN RAISE EXCEPTION 'Valor inválido ou pagamento atualizado. Reabra a cobrança.'; END IF;
 IF _data IS NULL OR _data > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Informe uma data de pagamento válida, não futura.'; END IF;
 SELECT * INTO e FROM public.emprestimos WHERE id = cb.emprestimo_id AND user_id = auth.uid();
 IF e.status <> 'ativo' OR e.renegociado_em IS NOT NULL THEN RAISE EXCEPTION 'Empréstimo não está ativo.'; END IF;
 SELECT * INTO cli FROM public.clientes WHERE id = e.cliente_id AND user_id = auth.uid();
 devido := round(cb.valor_previsto + floor(GREATEST(0,_data - cb.data_vencimento)::numeric / GREATEST(1,e.juros_atraso_cada_dias)) * e.juros_diario,2);
 IF _aplicar_desconto THEN
 IF NOT cli.antecipacao_ativa OR cb.data_vencimento - _data < cli.antecipacao_dias OR cli.antecipacao_desconto <= 0 OR cli.antecipacao_desconto >= cb.valor_previsto THEN RAISE EXCEPTION 'Pagamento fora da regra de antecipação.'; END IF;
 desconto := cli.antecipacao_desconto;
 IF _valor + desconto < devido THEN RAISE EXCEPTION 'O desconto só pode ser aplicado ao completar o pagamento antecipado.'; END IF;
 END IF;
 quitada := _valor + desconto >= devido;
 UPDATE public.cobrancas_juros SET valor_pago = _valor, desconto_antecipacao = desconto, data_pagamento = CASE WHEN quitada THEN _data ELSE NULL END, status = CASE WHEN quitada THEN 'pago' WHEN data_vencimento < (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN 'atrasado' ELSE 'pendente' END, pago_registrado_em = CASE WHEN quitada THEN now() ELSE NULL END WHERE id = cb.id;
END $$;
REVOKE ALL ON FUNCTION public.registrar_juros_com_antecipacao(uuid,numeric,numeric,date,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_juros_com_antecipacao(uuid,numeric,numeric,date,boolean) TO authenticated;