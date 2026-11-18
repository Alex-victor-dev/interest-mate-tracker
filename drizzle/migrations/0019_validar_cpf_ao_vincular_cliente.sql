CREATE OR REPLACE FUNCTION public.cpf_valido_sql(_cpf text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  d text := regexp_replace(coalesce(_cpf, ''), '\D', '', 'g');
  soma integer := 0;
  resto integer;
  i integer;
BEGIN
  IF length(d) <> 11 OR d ~ '^(\d)\1{10}$' THEN RETURN false; END IF;
  FOR i IN 1..9 LOOP soma := soma + substring(d from i for 1)::integer * (11 - i); END LOOP;
  resto := (soma * 10) % 11;
  IF resto = 10 THEN resto := 0; END IF;
  IF resto <> substring(d from 10 for 1)::integer THEN RETURN false; END IF;
  soma := 0;
  FOR i IN 1..10 LOOP soma := soma + substring(d from i for 1)::integer * (12 - i); END LOOP;
  resto := (soma * 10) % 11;
  IF resto = 10 THEN resto := 0; END IF;
  RETURN resto = substring(d from 11 for 1)::integer;
END $$;

CREATE OR REPLACE FUNCTION public.efetivar_formalizacao(_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  f public.formalizacoes;
  v_cpf text;
  v_cpf_cadastro text;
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
  IF NOT public.cpf_valido_sql(v_cpf) THEN RAISE EXCEPTION 'CPF do cliente inválido.'; END IF;

  IF f.cliente_id IS NOT NULL THEN
    SELECT id, cpf INTO v_cliente, v_cpf_cadastro FROM public.clientes
    WHERE id = f.cliente_id AND user_id = f.user_id;
    IF v_cliente IS NULL THEN RAISE EXCEPTION 'Cliente selecionado não encontrado.'; END IF;
    v_cpf_cadastro := regexp_replace(coalesce(v_cpf_cadastro, ''), '\D', '', 'g');
    IF public.cpf_valido_sql(v_cpf_cadastro) AND v_cpf_cadastro <> v_cpf THEN
      RAISE EXCEPTION 'O CPF da proposta não confere com o cliente selecionado.';
    END IF;
    IF NOT public.cpf_valido_sql(v_cpf_cadastro) THEN
      IF EXISTS (SELECT 1 FROM public.clientes WHERE user_id = f.user_id AND cpf = v_cpf AND id <> v_cliente) THEN
        RAISE EXCEPTION 'Este CPF já pertence a outro cliente. Selecione a ficha correta em uma nova proposta.';
      END IF;
      UPDATE public.clientes
      SET cpf = v_cpf, telefone = coalesce(nullif(telefone, ''), nullif(f.cliente->>'telefone', ''))
      WHERE id = v_cliente;
    END IF;
  ELSE
    SELECT id INTO v_cliente FROM public.clientes WHERE user_id = f.user_id AND cpf = v_cpf;
    IF v_cliente IS NULL THEN
      INSERT INTO public.clientes(user_id, nome, cpf, telefone)
      VALUES (f.user_id, f.cliente->>'nome', v_cpf, nullif(f.cliente->>'telefone',''))
      RETURNING id INTO v_cliente;
    END IF;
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