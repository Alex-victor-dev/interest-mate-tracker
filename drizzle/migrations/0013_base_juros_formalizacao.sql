ALTER TABLE public.formalizacoes
  ADD COLUMN base_juros text CHECK (base_juros IN ('valor_original','saldo_devedor'));
COMMENT ON COLUMN public.formalizacoes.base_juros IS 'Base dos juros escolhida antes da assinatura; NULL = proposta antiga (cálculo atual, sobre o valor original)';

CREATE OR REPLACE FUNCTION public.formalizacao_proposta_imutavel() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.valor_principal IS DISTINCT FROM OLD.valor_principal
     OR NEW.taxa_juros_mensal IS DISTINCT FROM OLD.taxa_juros_mensal
     OR NEW.periodicidade IS DISTINCT FROM OLD.periodicidade
     OR NEW.data_inicio IS DISTINCT FROM OLD.data_inicio
     OR NEW.data_vencimento IS DISTINCT FROM OLD.data_vencimento
     OR NEW.dia_vencimento IS DISTINCT FROM OLD.dia_vencimento
     OR NEW.condicoes IS DISTINCT FROM OLD.condicoes
     OR NEW.base_juros IS DISTINCT FROM OLD.base_juros
     OR NEW.credor IS DISTINCT FROM OLD.credor
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'As condições da proposta não podem ser alteradas.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.emprestimo_base_juros_imutavel() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.base_juros IS DISTINCT FROM OLD.base_juros THEN
    RAISE EXCEPTION 'A base de cálculo dos juros faz parte do contrato; para mudar, faça nova formalização.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER emprestimos_base_juros_imutavel BEFORE UPDATE OF base_juros ON public.emprestimos
FOR EACH ROW EXECUTE FUNCTION public.emprestimo_base_juros_imutavel();

CREATE OR REPLACE FUNCTION public.efetivar_formalizacao(_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  f public.formalizacoes;
  v_cpf text;
  v_cliente uuid;
  v_emp uuid;
BEGIN
  SELECT * INTO f FROM public.formalizacoes WHERE id = _id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Formalização não encontrada.'; END IF;
  IF f.emprestimo_id IS NOT NULL THEN RETURN f.emprestimo_id; END IF;
  IF f.status <> 'CONCLUIDO' OR f.pdf_final IS NULL THEN
    RAISE EXCEPTION 'A formalização precisa estar concluída com as duas assinaturas.';
  END IF;
  v_cpf := regexp_replace(coalesce(f.cliente->>'cpf',''), '\D', '', 'g');
  IF length(v_cpf) <> 11 THEN RAISE EXCEPTION 'CPF do cliente inválido.'; END IF;

  SELECT id INTO v_cliente FROM public.clientes WHERE user_id = f.user_id AND cpf = v_cpf;
  IF v_cliente IS NULL THEN
    INSERT INTO public.clientes(user_id, nome, cpf, telefone)
    VALUES (f.user_id, f.cliente->>'nome', v_cpf, nullif(f.cliente->>'telefone',''))
    RETURNING id INTO v_cliente;
  END IF;

  INSERT INTO public.emprestimos(user_id, cliente_id, valor_principal, taxa_juros_mensal, data_emprestimo, dia_vencimento, data_vencimento, observacoes, base_juros)
  VALUES (f.user_id, v_cliente, f.valor_principal, f.taxa_juros_mensal, f.data_inicio, f.dia_vencimento, f.data_vencimento,
          'Formalização digital ' || left(f.id::text, 8), f.base_juros)
  RETURNING id INTO v_emp;

  INSERT INTO public.documentos(user_id, cliente_id, emprestimo_id, nome_arquivo, caminho)
  VALUES (f.user_id, v_cliente, v_emp, 'Promissoria-' || left(f.id::text, 8) || '-assinada.pdf', f.pdf_final);

  UPDATE public.formalizacoes SET cliente_id = v_cliente, emprestimo_id = v_emp WHERE id = f.id;
  INSERT INTO public.formalizacao_eventos(formalizacao_id, user_id, tipo, descricao, ator)
  VALUES (f.id, f.user_id, 'EFETIVADO', 'Empréstimo cadastrado no sistema' ||
    CASE f.base_juros WHEN 'valor_original' THEN ' (juros sobre o valor original)'
                      WHEN 'saldo_devedor' THEN ' (juros sobre o saldo devedor)' ELSE '' END, 'credor');
  RETURN v_emp;
END $$;
GRANT EXECUTE ON FUNCTION public.efetivar_formalizacao(uuid) TO authenticated;