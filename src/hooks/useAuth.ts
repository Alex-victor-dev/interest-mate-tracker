import { useNavigate } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

import { supabase } from "@/integrations/supabase/client";

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, novaSessao) => {
      setSession(novaSessao);
      setCarregando(false);
    });
    supabase.auth.getSession().then(({ data: atual }) => {
      setSession(atual.session);
      setCarregando(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return { session, carregando, usuario: session?.user ?? null };
}

/** Redireciona para /auth quando não há sessão. */
export function useProtegido() {
  const { session, carregando } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!carregando && !session) navigate({ to: "/auth", replace: true });
  }, [carregando, session, navigate]);

  return { session, carregando };
}
