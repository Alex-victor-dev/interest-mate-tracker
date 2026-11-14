ALTER TABLE public.emprestimos ADD COLUMN IF NOT EXISTS repasse boolean NOT NULL DEFAULT false;
ALTER TABLE public.emprestimos ADD COLUMN IF NOT EXISTS cliente_final text;