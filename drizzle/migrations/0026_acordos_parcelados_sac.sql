CREATE TABLE public.acordos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, emprestimo_id uuid NOT NULL UNIQUE REFERENCES public.emprestimos(id) ON DELETE CASCADE,
 montante numeric(14,2) NOT NULL CHECK(montante>0), principal_origem numeric(14,2) NOT NULL CHECK(principal_origem>=0), juros_abertos_origem numeric(14,2) NOT NULL CHECK(juros_abertos_origem>=0),
 taxa_mensal numeric(8,4) NOT NULL CHECK(taxa_mensal>=0 AND taxa_mensal<=100), quantidade integer NOT NULL CHECK(quantidade BETWEEN 1 AND 120), primeiro_vencimento date NOT NULL, motivo text NOT NULL CHECK(length(trim(motivo))>=3),
 status text NOT NULL DEFAULT 'ativo' CHECK(status IN('ativo','quitado')), chave uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX acordos_user_idx ON public.acordos(user_id);
GRANT SELECT ON public.acordos TO authenticated; GRANT ALL ON public.acordos TO service_role;
ALTER TABLE public.acordos ENABLE ROW LEVEL SECURITY;
CREATE POLICY acordos_dono ON public.acordos FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE TABLE public.acordo_parcelas (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), acordo_id uuid NOT NULL REFERENCES public.acordos(id) ON DELETE CASCADE, user_id uuid NOT NULL, numero integer NOT NULL CHECK(numero>0), vencimento date NOT NULL, saldo_inicial numeric(14,2) NOT NULL, amortizacao numeric(14,2) NOT NULL CHECK(amortizacao>0), juros numeric(14,2) NOT NULL CHECK(juros>=0), valor_pago numeric(14,2) NOT NULL DEFAULT 0 CHECK(valor_pago>=0), UNIQUE(acordo_id,numero)
);
CREATE INDEX acordo_parcelas_user_idx ON public.acordo_parcelas(user_id);
GRANT SELECT ON public.acordo_parcelas TO authenticated; GRANT ALL ON public.acordo_parcelas TO service_role;
ALTER TABLE public.acordo_parcelas ENABLE ROW LEVEL SECURITY;
CREATE POLICY acordo_parcelas_dono ON public.acordo_parcelas FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE TABLE public.acordo_recebimentos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, parcela_id uuid NOT NULL REFERENCES public.acordo_parcelas(id) ON DELETE CASCADE, valor numeric(14,2) NOT NULL CHECK(valor>0), data_pagamento date NOT NULL, chave uuid NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX acordo_recebimentos_user_idx ON public.acordo_recebimentos(user_id);
CREATE INDEX acordo_recebimentos_parcela_idx ON public.acordo_recebimentos(parcela_id);
GRANT SELECT ON public.acordo_recebimentos TO authenticated; GRANT ALL ON public.acordo_recebimentos TO service_role;
ALTER TABLE public.acordo_recebimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY acordo_recebimentos_dono ON public.acordo_recebimentos FOR SELECT TO authenticated USING(user_id=auth.uid());
ALTER TABLE public.emprestimos ADD COLUMN renegociado_em timestamptz;
ALTER TABLE public.cobrancas_juros ADD COLUMN substituida_acordo_id uuid REFERENCES public.acordos(id) ON DELETE SET NULL;
CREATE INDEX cobrancas_acordo_idx ON public.cobrancas_juros(substituida_acordo_id);
CREATE OR REPLACE FUNCTION public.criar_acordo(_emprestimo uuid,_montante numeric,_taxa numeric,_quantidade integer,_primeiro date,_motivo text,_chave uuid,_principal_esperado numeric,_juros_esperados numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.emprestimos; a uuid; principal numeric; abertos numeric; saldo numeric; amort numeric; j numeric; i integer; v date;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado.'; END IF;
 SELECT id INTO a FROM public.acordos WHERE chave=_chave AND user_id=auth.uid(); IF a IS NOT NULL THEN RETURN a; END IF;
 SELECT * INTO e FROM public.emprestimos WHERE id=_emprestimo AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND OR e.status<>'ativo' OR e.renegociado_em IS NOT NULL THEN RAISE EXCEPTION 'Empréstimo indisponível para acordo.'; END IF;
 IF e.socio_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.socio_capital_origem WHERE emprestimo_id=e.id) THEN RAISE EXCEPTION 'Este empréstimo tem capital de sócio. Defina a participação no acordo antes de renegociar.'; END IF;
 IF EXISTS(SELECT 1 FROM public.comprovantes_pagamento WHERE emprestimo_id=e.id AND status='aguardando') THEN RAISE EXCEPTION 'Revise os comprovantes pendentes antes de confirmar o acordo.'; END IF;
 PERFORM id FROM public.cobrancas_juros WHERE emprestimo_id=e.id FOR UPDATE;
 principal:=greatest(0,e.valor_principal-coalesce((SELECT sum(valor) FROM public.pagamento_partes WHERE emprestimo_id=e.id AND tipo='principal'),0));
 SELECT coalesce(sum(greatest(0,valor_previsto+floor(greatest(0,((now() AT TIME ZONE 'America/Sao_Paulo')::date-data_vencimento))::numeric/e.juros_atraso_cada_dias)*e.juros_diario-coalesce(valor_pago,0))),0) INTO abertos FROM public.cobrancas_juros WHERE emprestimo_id=e.id AND data_pagamento IS NULL AND status<>'pago' AND substituida_acordo_id IS NULL;
 IF round(principal,2)<>round(_principal_esperado,2) OR round(abertos,2)<>round(_juros_esperados,2) THEN RAISE EXCEPTION 'Os valores mudaram. Atualize a simulação antes de confirmar.'; END IF;
 IF _montante IS NULL OR _montante<=0 OR _montante>principal+abertos OR _taxa IS NULL OR _taxa<0 OR _taxa>100 OR _quantidade IS NULL OR _quantidade<1 OR _quantidade>120 OR round(_montante*100)<_quantidade OR _primeiro IS NULL OR _primeiro<(now() AT TIME ZONE 'America/Sao_Paulo')::date OR length(trim(coalesce(_motivo,'')))<3 THEN RAISE EXCEPTION 'Confira montante, taxa, parcelas, vencimento e motivo do acordo.'; END IF;
 INSERT INTO public.acordos(user_id,emprestimo_id,montante,principal_origem,juros_abertos_origem,taxa_mensal,quantidade,primeiro_vencimento,motivo,chave) VALUES(auth.uid(),e.id,round(_montante,2),principal,abertos,_taxa,_quantidade,_primeiro,trim(_motivo),_chave) RETURNING id INTO a;
 saldo:=round(_montante,2); amort:=trunc(saldo/_quantidade,2);
 FOR i IN 1.._quantidade LOOP
 v:= (date_trunc('month',_primeiro)+make_interval(months=>i-1))::date;
 v:=v+least(extract(day FROM _primeiro)::integer,extract(day FROM (v+interval '1 month - 1 day'))::integer)-1;
 j:=round(saldo*_taxa/100,2);
 INSERT INTO public.acordo_parcelas(acordo_id,user_id,numero,vencimento,saldo_inicial,amortizacao,juros) VALUES(a,auth.uid(),i,v,saldo,CASE WHEN i=_quantidade THEN saldo ELSE amort END,j);
 saldo:=saldo-CASE WHEN i=_quantidade THEN saldo ELSE amort END;
 END LOOP;
 UPDATE public.cobrancas_juros SET substituida_acordo_id=a WHERE emprestimo_id=e.id AND data_pagamento IS NULL AND status<>'pago';
 UPDATE public.emprestimos SET renegociado_em=now() WHERE id=e.id;
 RETURN a;
END $$;
REVOKE ALL ON FUNCTION public.criar_acordo(uuid,numeric,numeric,integer,date,text,uuid,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.criar_acordo(uuid,numeric,numeric,integer,date,text,uuid,numeric,numeric) TO authenticated;
CREATE OR REPLACE FUNCTION public.receber_parcela_acordo(_parcela uuid,_valor numeric,_data date,_chave uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.acordo_parcelas; r uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Acesso não autorizado.'; END IF;
 SELECT id INTO r FROM public.acordo_recebimentos WHERE chave=_chave AND user_id=auth.uid(); IF r IS NOT NULL THEN RETURN r; END IF;
 SELECT * INTO p FROM public.acordo_parcelas WHERE id=_parcela AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Parcela não encontrada.'; END IF;
 PERFORM id FROM public.acordos WHERE id=p.acordo_id FOR UPDATE;
 IF _valor IS NULL OR round(_valor,2)<=0 OR round(_valor,2)>p.amortizacao+p.juros-p.valor_pago OR _data IS NULL OR _data>(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Confira o valor recebido e a data do pagamento.'; END IF;
 IF EXISTS(SELECT 1 FROM public.acordo_parcelas WHERE acordo_id=p.acordo_id AND numero<p.numero AND valor_pago<amortizacao+juros) THEN RAISE EXCEPTION 'Conclua a parcela anterior antes de receber a próxima.'; END IF;
 INSERT INTO public.acordo_recebimentos(user_id,parcela_id,valor,data_pagamento,chave) VALUES(auth.uid(),p.id,round(_valor,2),_data,_chave) RETURNING id INTO r;
 UPDATE public.acordo_parcelas SET valor_pago=valor_pago+round(_valor,2) WHERE id=p.id;
 IF NOT EXISTS(SELECT 1 FROM public.acordo_parcelas WHERE acordo_id=p.acordo_id AND valor_pago<amortizacao+juros) THEN UPDATE public.acordos SET status='quitado' WHERE id=p.acordo_id; END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.receber_parcela_acordo(uuid,numeric,date,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.receber_parcela_acordo(uuid,numeric,date,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.proteger_cobranca_renegociada() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.emprestimos WHERE id=NEW.emprestimo_id AND renegociado_em IS NOT NULL) THEN RAISE EXCEPTION 'Este contrato foi substituído por um acordo. Use as parcelas do acordo.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER proteger_cobranca_renegociada BEFORE INSERT OR UPDATE ON public.cobrancas_juros FOR EACH ROW EXECUTE FUNCTION public.proteger_cobranca_renegociada();
CREATE TRIGGER proteger_recebimento_renegociado BEFORE INSERT ON public.pagamentos FOR EACH ROW EXECUTE FUNCTION public.proteger_cobranca_renegociada();