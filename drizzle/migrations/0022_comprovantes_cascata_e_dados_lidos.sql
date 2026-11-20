ALTER TABLE public.comprovantes_pagamento
  DROP CONSTRAINT comprovantes_pagamento_cliente_id_fkey,
  DROP CONSTRAINT comprovantes_pagamento_emprestimo_id_fkey,
  DROP CONSTRAINT comprovantes_pagamento_cobranca_id_fkey,
  ADD CONSTRAINT comprovantes_pagamento_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES public.clientes(id) ON DELETE CASCADE,
  ADD CONSTRAINT comprovantes_pagamento_emprestimo_id_fkey FOREIGN KEY (emprestimo_id) REFERENCES public.emprestimos(id) ON DELETE CASCADE,
  ADD CONSTRAINT comprovantes_pagamento_cobranca_id_fkey FOREIGN KEY (cobranca_id) REFERENCES public.cobrancas_juros(id) ON DELETE CASCADE;
ALTER TABLE public.comprovantes_pagamento ADD COLUMN dados_lidos jsonb;