CREATE TABLE public.acordo_origens (
 acordo_id uuid NOT NULL REFERENCES public.acordos(id) ON DELETE CASCADE,
 emprestimo_id uuid PRIMARY KEY REFERENCES public.emprestimos(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 principal numeric(14,2) NOT NULL CHECK(principal>=0), juros_abertos numeric(14,2) NOT NULL CHECK(juros_abertos>=0)
);
CREATE INDEX acordo_origens_acordo_idx ON public.acordo_origens(acordo_id);
CREATE INDEX acordo_origens_user_idx ON public.acordo_origens(user_id);
GRANT SELECT ON public.acordo_origens TO authenticated;
GRANT ALL ON public.acordo_origens TO service_role;
ALTER TABLE public.acordo_origens ENABLE ROW LEVEL SECURITY;
CREATE POLICY acordo_origens_dono ON public.acordo_origens FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
INSERT INTO public.acordo_origens(acordo_id,emprestimo_id,user_id,principal,juros_abertos) SELECT id,emprestimo_id,user_id,principal_origem,juros_abertos_origem FROM public.acordos;
COMMENT ON COLUMN public.acordos.emprestimo_id IS 'Compatibility anchor for the first originating loan; complete origins are in acordo_origens.';
CREATE OR REPLACE FUNCTION public.criar_acordo_agrupado(_origens jsonb,_montante numeric,_taxa numeric,_quantidade integer,_primeiro date,_motivo text,_chave uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.emprestimos; a uuid; cliente uuid; primeiro_id uuid; principal numeric; abertos numeric; principal_total numeric:=0; juros_total numeric:=0; saldo numeric; amort numeric; j numeric; i integer; v date; o jsonb; conferidas jsonb:='[]'::jsonb; ids uuid[];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado.'; END IF;
 IF _chave IS NULL THEN RAISE EXCEPTION 'Informe a identificação da operação.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||_chave::text,0));
 SELECT id INTO a FROM public.acordos WHERE chave=_chave AND user_id=auth.uid(); IF a IS NOT NULL THEN RETURN a; END IF;
 IF _origens IS NULL OR jsonb_typeof(_origens)<>'array' THEN RAISE EXCEPTION 'Selecione os empréstimos.'; END IF;
 IF jsonb_array_length(_origens)<1 OR jsonb_array_length(_origens)>20 THEN RAISE EXCEPTION 'Selecione entre 1 e 20 empréstimos.'; END IF;
 SELECT array_agg((x->>'emprestimo')::uuid ORDER BY x->>'emprestimo') INTO ids FROM jsonb_array_elements(_origens) x;
 IF (SELECT count(DISTINCT x) FROM unnest(ids) x)<>jsonb_array_length(_origens) OR array_position(ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Não repita empréstimos no acordo.'; END IF;
 PERFORM id FROM public.emprestimos WHERE id=ANY(ids) AND user_id=auth.uid() ORDER BY id FOR UPDATE;
 FOR o IN SELECT value FROM jsonb_array_elements(_origens) ORDER BY value->>'emprestimo' LOOP
 SELECT * INTO e FROM public.emprestimos WHERE id=(o->>'emprestimo')::uuid AND user_id=auth.uid();
 IF NOT FOUND OR e.status<>'ativo' OR e.renegociado_em IS NOT NULL OR EXISTS(SELECT 1 FROM public.acordo_origens WHERE emprestimo_id=e.id) OR EXISTS(SELECT 1 FROM public.acordos WHERE emprestimo_id=e.id) THEN RAISE EXCEPTION 'Empréstimo indisponível para acordo.'; END IF;
 IF cliente IS NULL THEN cliente:=e.cliente_id; primeiro_id:=e.id; ELSIF cliente<>e.cliente_id THEN RAISE EXCEPTION 'Todos os empréstimos devem ser do mesmo cliente.'; END IF;
 IF e.socio_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.socio_capital_origem WHERE emprestimo_id=e.id) THEN RAISE EXCEPTION 'Este empréstimo tem capital de sócio. Defina a participação no acordo antes de renegociar.'; END IF;
 IF EXISTS(SELECT 1 FROM public.comprovantes_pagamento WHERE emprestimo_id=e.id AND status='aguardando') THEN RAISE EXCEPTION 'Revise os comprovantes pendentes antes de confirmar o acordo.'; END IF;
 PERFORM id FROM public.cobrancas_juros WHERE emprestimo_id=e.id ORDER BY id FOR UPDATE;
 principal:=greatest(0,e.valor_principal-coalesce((SELECT sum(valor) FROM public.pagamento_partes WHERE emprestimo_id=e.id AND tipo='principal'),0));
 SELECT coalesce(sum(greatest(0,valor_previsto+floor(greatest(0,((now() AT TIME ZONE 'America/Sao_Paulo')::date-data_vencimento))::numeric/e.juros_atraso_cada_dias)*e.juros_diario-coalesce(valor_pago,0))),0) INTO abertos FROM public.cobrancas_juros WHERE emprestimo_id=e.id AND data_pagamento IS NULL AND status<>'pago' AND substituida_acordo_id IS NULL;
 IF o->>'principalEsperado' IS NULL OR o->>'jurosEsperados' IS NULL OR round(principal,2)<>round((o->>'principalEsperado')::numeric,2) OR round(abertos,2)<>round((o->>'jurosEsperados')::numeric,2) THEN RAISE EXCEPTION 'Os valores mudaram. Atualize a simulação antes de confirmar.'; END IF;
 principal_total:=principal_total+principal; juros_total:=juros_total+abertos;
 conferidas:=conferidas||jsonb_build_array(jsonb_build_object('emprestimo',e.id,'principal',principal,'juros',abertos));
 END LOOP;
 IF _montante IS NULL OR round(_montante,2)<=0 OR round(_montante,2)>principal_total+juros_total OR _taxa IS NULL OR _taxa<0 OR _taxa>100 OR _quantidade IS NULL OR _quantidade<1 OR _quantidade>120 OR round(_montante*100)<_quantidade OR _primeiro IS NULL OR _primeiro<(now() AT TIME ZONE 'America/Sao_Paulo')::date OR length(trim(coalesce(_motivo,'')))<3 OR length(_motivo)>1000 THEN RAISE EXCEPTION 'Confira montante, taxa, parcelas, vencimento e motivo do acordo.'; END IF;
 INSERT INTO public.acordos(user_id,emprestimo_id,montante,principal_origem,juros_abertos_origem,taxa_mensal,quantidade,primeiro_vencimento,motivo,chave) VALUES(auth.uid(),primeiro_id,round(_montante,2),principal_total,juros_total,_taxa,_quantidade,_primeiro,trim(_motivo),_chave) RETURNING id INTO a;
 INSERT INTO public.acordo_origens(acordo_id,emprestimo_id,user_id,principal,juros_abertos) SELECT a,(x->>'emprestimo')::uuid,auth.uid(),(x->>'principal')::numeric,(x->>'juros')::numeric FROM jsonb_array_elements(conferidas) x;
 saldo:=round(_montante,2); amort:=trunc(saldo/_quantidade,2);
 FOR i IN 1.._quantidade LOOP
 v:=(date_trunc('month',_primeiro)+make_interval(months=>i-1))::date;
 v:=v+least(extract(day FROM _primeiro)::integer,extract(day FROM (v+interval '1 month - 1 day'))::integer)-1;
 j:=round(saldo*_taxa/100,2);
 INSERT INTO public.acordo_parcelas(acordo_id,user_id,numero,vencimento,saldo_inicial,amortizacao,juros) VALUES(a,auth.uid(),i,v,saldo,CASE WHEN i=_quantidade THEN saldo ELSE amort END,j);
 saldo:=saldo-CASE WHEN i=_quantidade THEN saldo ELSE amort END;
 END LOOP;
 UPDATE public.cobrancas_juros SET substituida_acordo_id=a WHERE emprestimo_id=ANY(ids) AND data_pagamento IS NULL AND status<>'pago' AND substituida_acordo_id IS NULL;
 UPDATE public.emprestimos SET renegociado_em=now() WHERE id=ANY(ids);
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.criar_acordo_agrupado(jsonb,numeric,numeric,integer,date,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.criar_acordo_agrupado(jsonb,numeric,numeric,integer,date,text,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.criar_acordo(_emprestimo uuid,_montante numeric,_taxa numeric,_quantidade integer,_primeiro date,_motivo text,_chave uuid,_principal_esperado numeric,_juros_esperados numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 RETURN public.criar_acordo_agrupado(jsonb_build_array(jsonb_build_object('emprestimo',_emprestimo,'principalEsperado',_principal_esperado,'jurosEsperados',_juros_esperados)),_montante,_taxa,_quantidade,_primeiro,_motivo,_chave);
END $$;