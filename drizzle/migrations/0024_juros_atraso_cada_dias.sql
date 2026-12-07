ALTER TABLE public.emprestimos
  ADD COLUMN IF NOT EXISTS juros_atraso_cada_dias smallint NOT NULL DEFAULT 1
  CHECK (juros_atraso_cada_dias >= 1 AND juros_atraso_cada_dias <= 365);