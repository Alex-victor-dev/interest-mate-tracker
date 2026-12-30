ALTER TABLE public.formalizacoes ADD COLUMN localizacao jsonb;
COMMENT ON COLUMN public.formalizacoes.localizacao IS 'Localização do cliente no aceite: {lat,lng,precisao(m),em}';

DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO STRICT d FROM pg_proc p
   WHERE p.proname = 'efetivar_formalizacao' AND p.pronamespace = 'public'::regnamespace;
  IF position('anexo-selfie-' in d) = 0 THEN
    d := replace(d, 'WHEN v_arq LIKE ''anexo-cpf-%''',
      'WHEN v_arq LIKE ''anexo-selfie-%'' THEN ''Foto com o documento'' WHEN v_arq LIKE ''anexo-cpf-%''');
    IF position('anexo-selfie-' in d) = 0 THEN RAISE EXCEPTION 'efetivar_formalizacao: trecho dos anexos não encontrado'; END IF;
    EXECUTE d;
  END IF;
END $$;