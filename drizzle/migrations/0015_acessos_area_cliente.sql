CREATE TABLE public.acessos_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  cliente_id uuid NOT NULL UNIQUE REFERENCES public.clientes(id) ON DELETE CASCADE,
  link_token text NOT NULL UNIQUE,
  codigo text,
  cliente_user_id uuid,
  tentativas_falhas integer NOT NULL DEFAULT 0,
  bloqueado_ate timestamptz,
  revogado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX acessos_cliente_cliente_user_idx ON public.acessos_cliente(cliente_user_id);
GRANT SELECT ON public.acessos_cliente TO authenticated;
GRANT ALL ON public.acessos_cliente TO service_role;
ALTER TABLE public.acessos_cliente ENABLE ROW LEVEL SECURITY;
CREATE POLICY acessos_cliente_dono_le ON public.acessos_cliente FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.acesso_cliente_mesmo_dono() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.clientes c WHERE c.id = NEW.cliente_id AND c.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Cliente não pertence a este credor';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER acessos_cliente_dono BEFORE INSERT OR UPDATE ON public.acessos_cliente
FOR EACH ROW EXECUTE FUNCTION public.acesso_cliente_mesmo_dono();