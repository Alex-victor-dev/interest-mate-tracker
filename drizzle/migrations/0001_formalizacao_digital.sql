CREATE TABLE public.credor_perfil (
  user_id uuid PRIMARY KEY,
  nome text NOT NULL,
  cpf text NOT NULL,
  rg text,
  endereco text,
  cidade text,
  telefone text,
  email text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.credor_perfil TO authenticated;
GRANT ALL ON public.credor_perfil TO service_role;
ALTER TABLE public.credor_perfil ENABLE ROW LEVEL SECURITY;
CREATE POLICY credor_own ON public.credor_perfil FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.formalizacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expira_em timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'LINK_GERADO',
  valor_principal numeric NOT NULL CHECK (valor_principal > 0),
  taxa_juros_mensal numeric NOT NULL CHECK (taxa_juros_mensal >= 0),
  periodicidade text NOT NULL DEFAULT 'mensal',
  data_inicio date NOT NULL,
  data_vencimento date NOT NULL,
  dia_vencimento smallint NOT NULL DEFAULT 1,
  condicoes text,
  local_emissao text,
  credor jsonb NOT NULL,
  cliente jsonb NOT NULL DEFAULT '{}'::jsonb,
  anexos text[] NOT NULL DEFAULT '{}',
  pdf_gerado text,
  pdf_cliente_assinado text,
  pdf_final text,
  motivo_rejeicao text,
  cliente_id uuid,
  emprestimo_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.formalizacoes TO authenticated;
GRANT ALL ON public.formalizacoes TO service_role;
ALTER TABLE public.formalizacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY formalizacoes_own ON public.formalizacoes FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX formalizacoes_user_idx ON public.formalizacoes(user_id, created_at DESC);

-- Condições financeiras imutáveis após a criação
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
     OR NEW.credor IS DISTINCT FROM OLD.credor
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'As condições da proposta não podem ser alteradas.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER formalizacoes_imutavel BEFORE UPDATE ON public.formalizacoes
FOR EACH ROW EXECUTE FUNCTION public.formalizacao_proposta_imutavel();

CREATE TABLE public.formalizacao_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  formalizacao_id uuid NOT NULL REFERENCES public.formalizacoes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  tipo text NOT NULL,
  descricao text NOT NULL,
  ator text NOT NULL,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.formalizacao_eventos TO authenticated;
GRANT ALL ON public.formalizacao_eventos TO service_role;
ALTER TABLE public.formalizacao_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY eventos_select ON public.formalizacao_eventos FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY eventos_insert ON public.formalizacao_eventos FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND ator = 'credor');

-- Efetivação transacional e idempotente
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

  INSERT INTO public.emprestimos(user_id, cliente_id, valor_principal, taxa_juros_mensal, data_emprestimo, dia_vencimento, data_vencimento, observacoes)
  VALUES (f.user_id, v_cliente, f.valor_principal, f.taxa_juros_mensal, f.data_inicio, f.dia_vencimento, f.data_vencimento,
          'Formalização digital ' || left(f.id::text, 8))
  RETURNING id INTO v_emp;

  INSERT INTO public.documentos(user_id, cliente_id, emprestimo_id, nome_arquivo, caminho)
  VALUES (f.user_id, v_cliente, v_emp, 'Promissoria-' || left(f.id::text, 8) || '-assinada.pdf', f.pdf_final);

  UPDATE public.formalizacoes SET cliente_id = v_cliente, emprestimo_id = v_emp WHERE id = f.id;
  INSERT INTO public.formalizacao_eventos(formalizacao_id, user_id, tipo, descricao, ator)
  VALUES (f.id, f.user_id, 'EFETIVADO', 'Empréstimo cadastrado no sistema', 'credor');
  RETURN v_emp;
END $$;
GRANT EXECUTE ON FUNCTION public.efetivar_formalizacao(uuid) TO authenticated;