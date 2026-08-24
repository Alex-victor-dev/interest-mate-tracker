CREATE TABLE public.clientes (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  nome text NOT NULL,
  telefone text,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clientes TO authenticated;
GRANT ALL ON public.clientes TO service_role;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "clientes_own" ON public.clientes FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE public.emprestimos (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  valor_principal numeric(14,2) NOT NULL,
  taxa_juros_mensal numeric(6,3) NOT NULL,
  data_emprestimo date NOT NULL,
  dia_vencimento smallint NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'ativo',
  data_quitacao date,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT emprestimos_status_check CHECK (status IN ('ativo','quitado')),
  CONSTRAINT emprestimos_dia_check CHECK (dia_vencimento BETWEEN 1 AND 31)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.emprestimos TO authenticated;
GRANT ALL ON public.emprestimos TO service_role;
ALTER TABLE public.emprestimos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "emprestimos_own" ON public.emprestimos FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX emprestimos_cliente_idx ON public.emprestimos(cliente_id);

CREATE TABLE public.cobrancas_juros (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  mes_referencia date NOT NULL,
  valor_previsto numeric(14,2) NOT NULL,
  data_vencimento date NOT NULL,
  valor_pago numeric(14,2),
  data_pagamento date,
  status text NOT NULL DEFAULT 'pendente',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cobrancas_status_check CHECK (status IN ('pendente','pago','atrasado')),
  CONSTRAINT cobrancas_unicas UNIQUE (emprestimo_id, mes_referencia)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cobrancas_juros TO authenticated;
GRANT ALL ON public.cobrancas_juros TO service_role;
ALTER TABLE public.cobrancas_juros ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cobrancas_own" ON public.cobrancas_juros FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX cobrancas_emprestimo_idx ON public.cobrancas_juros(emprestimo_id);

CREATE TABLE public.quitacoes (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  emprestimo_id uuid NOT NULL REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  data_quitacao date NOT NULL,
  valor_principal_pago numeric(14,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.quitacoes TO authenticated;
GRANT ALL ON public.quitacoes TO service_role;
ALTER TABLE public.quitacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "quitacoes_own" ON public.quitacoes FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER clientes_updated_at BEFORE UPDATE ON public.clientes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER emprestimos_updated_at BEFORE UPDATE ON public.emprestimos FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER cobrancas_updated_at BEFORE UPDATE ON public.cobrancas_juros FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();