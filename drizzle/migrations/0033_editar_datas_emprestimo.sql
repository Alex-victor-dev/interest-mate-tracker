CREATE OR REPLACE FUNCTION public.editar_datas_emprestimo(_emprestimo uuid, _data date, _dia integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.emprestimos; primeiro date; hoje date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.'; END IF;
 SELECT * INTO e FROM public.emprestimos WHERE id=_emprestimo AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Empréstimo não encontrado.'; END IF;
 IF e.status<>'ativo' OR e.renegociado_em IS NOT NULL THEN RAISE EXCEPTION 'Só é possível editar empréstimos ativos sem acordo.'; END IF;
 IF _data IS NULL OR _data>hoje OR _data<date '1900-01-01' OR _dia IS NULL OR _dia<1 OR _dia>31 THEN RAISE EXCEPTION 'Informe uma data válida, não futura, e um dia de 1 a 31.'; END IF;
 PERFORM id FROM public.cobrancas_juros WHERE emprestimo_id=e.id ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.cobrancas_juros WHERE emprestimo_id=e.id AND (data_pagamento IS NOT NULL OR coalesce(valor_pago,0)<>0 OR desconto_antecipacao<>0 OR status='pago' OR substituida_acordo_id IS NOT NULL))
 OR EXISTS(SELECT 1 FROM public.pagamentos WHERE emprestimo_id=e.id)
 OR EXISTS(SELECT 1 FROM public.pagamento_partes WHERE emprestimo_id=e.id)
 OR EXISTS(SELECT 1 FROM public.comprovantes_pagamento WHERE emprestimo_id=e.id)
 OR EXISTS(SELECT 1 FROM public.acordo_origens WHERE emprestimo_id=e.id)
 OR EXISTS(SELECT 1 FROM public.acordos WHERE emprestimo_id=e.id)
 THEN RAISE EXCEPTION 'Este empréstimo tem pagamento, comprovante ou acordo. As datas não podem ser alteradas para preservar o histórico.'; END IF;
 primeiro := (date_trunc('month',_data)+interval '1 month')::date;
 UPDATE public.emprestimos SET data_emprestimo=_data,dia_vencimento=_dia WHERE id=e.id;
 DELETE FROM public.cobrancas_juros WHERE emprestimo_id=e.id AND mes_referencia<primeiro;
 UPDATE public.cobrancas_juros SET data_vencimento=mes_referencia+least(_dia,extract(day FROM (mes_referencia+interval '1 month - 1 day'))::integer)-1,
 status=CASE WHEN mes_referencia+least(_dia,extract(day FROM (mes_referencia+interval '1 month - 1 day'))::integer)-1<hoje THEN 'atrasado' ELSE 'pendente' END WHERE emprestimo_id=e.id;
 INSERT INTO public.cobrancas_juros(user_id,emprestimo_id,mes_referencia,valor_previsto,data_vencimento,status)
 VALUES(e.user_id,e.id,primeiro,round(e.valor_principal*e.taxa_juros_mensal/100,2),primeiro+least(_dia,extract(day FROM (primeiro+interval '1 month - 1 day'))::integer)-1,
 CASE WHEN primeiro+least(_dia,extract(day FROM (primeiro+interval '1 month - 1 day'))::integer)-1<hoje THEN 'atrasado' ELSE 'pendente' END)
 ON CONFLICT(emprestimo_id,mes_referencia) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.editar_datas_emprestimo(uuid,date,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.editar_datas_emprestimo(uuid,date,integer) TO authenticated;