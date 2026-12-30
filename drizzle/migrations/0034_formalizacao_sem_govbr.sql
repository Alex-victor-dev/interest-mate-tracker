CREATE OR REPLACE FUNCTION public.efetivar_formalizacao(_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  f public.formalizacoes;
  v_cpf text;
  v_cpf_cadastro text;
  v_cliente uuid;
  v_emp uuid;
  v_pdf text;
  v_anexo text;
  v_arq text;
  v_tipo text;
  v_n integer := 0;
BEGIN
  SELECT * INTO f FROM public.formalizacoes WHERE id = _id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Formalização não encontrada.'; END IF;
  IF f.emprestimo_id IS NOT NULL THEN RETURN f.emprestimo_id; END IF;
  v_pdf := coalesce(f.pdf_final, f.pdf_cliente_assinado, f.pdf_gerado);
  IF f.status <> 'CONCLUIDO' OR v_pdf IS NULL THEN
    RAISE EXCEPTION 'A formalização precisa estar aceita pelo cliente e aprovada por você.';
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
  VALUES (f.user_id, v_cliente, v_emp,
          'Promissoria-' || left(f.id::text, 8) || CASE WHEN f.pdf_final IS NOT NULL THEN '-assinada.pdf' ELSE '-aceita.pdf' END, v_pdf);

  FOREACH v_anexo IN ARRAY coalesce(f.anexos, '{}'::text[]) LOOP
    v_n := v_n + 1;
    v_arq := regexp_replace(v_anexo, '^.*/', '');
    v_tipo := CASE
      WHEN v_arq LIKE 'anexo-cpf-%' THEN 'CPF'
      WHEN v_arq LIKE 'anexo-endereco-%' THEN 'Comprovante de endereco'
      WHEN v_arq LIKE 'anexo-outro-%' THEN 'Outro documento'
      ELSE 'RG ou CNH' END;
    INSERT INTO public.documentos(user_id, cliente_id, emprestimo_id, nome_arquivo, caminho)
    VALUES (f.user_id, v_cliente, v_emp, v_tipo || ' ' || v_n || coalesce(substring(v_arq from '\.[a-z0-9]+$'), ''), v_anexo);
  END LOOP;

  UPDATE public.formalizacoes SET cliente_id = v_cliente, emprestimo_id = v_emp WHERE id = f.id;
  INSERT INTO public.formalizacao_eventos(formalizacao_id, user_id, tipo, descricao, ator)
  VALUES (f.id, f.user_id, 'EFETIVADO', 'Empréstimo cadastrado no sistema' ||
    CASE f.base_juros WHEN 'valor_original' THEN ' (juros sobre o valor original)'
                      WHEN 'saldo_devedor' THEN ' (juros sobre o saldo devedor)' ELSE '' END, 'credor');
  RETURN v_emp;
END $$;
GRANT EXECUTE ON FUNCTION public.efetivar_formalizacao(uuid) TO authenticated;