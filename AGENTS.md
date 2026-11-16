<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Formalização digital: public client link pages call token-validated server functions in `src/lib/formalizacao.functions.ts` (admin client only after token hash check); proposal terms are immutable via DB trigger and loans are created only through the idempotent `efetivar_formalizacao` SQL function. Why: unauthenticated clients must never write tables directly or alter terms.
- Pedidos públicos de empréstimo (`/pedir/$codigo`, codigo = id do credor) gravam só via server function `enviarSolicitacao` com cliente admin após validar o credor e limite diário por telefone. Why: visitantes anônimos nunca escrevem tabelas direto.
- O Pix copia e cola é gerado no próprio app em `src/lib/pix.ts` (BR Code EMV + CRC16), sem nenhum serviço externo; a chave do credor mora em `credor_perfil.chave_pix` e só entra na mensagem quando passa em `chavePixValida`. Why: cobrança sem API paga e sem expor a chave de quem empresta.
- Sócios: partners join via `/convite/$token` (token in `socios.convite_token`) and read their loans only through `painelSocio` in `src/lib/socio.functions.ts` (auth + admin client filtered by `socio_user_id`). Why: partners must never get RLS access to the lender's tables.
- Partner reminders use only lender name/phone fetched from accepted partner links in `painelSocio`, with `lembreteSocio` generating manual WhatsApp links for overdue active loans. Why: investors contact the responsible lender, not the final borrower, and cannot change payments.
- Secondary capital ownership is stored in `socio_capital_origem`, edited only through authenticated `salvarOrigemCapital` after validating both the accepted upstream link and the user's own partner; it never duplicates loans or changes upstream payments. Why: capital passed through an intermediary must retain separate ownership and configurable interest shares.
- Monthly interest totals use the shared `resumoJurosMes` calculation in the dashboard and monthly report. Why: payments must not be counted again as outstanding forecasts.
- Recurring monthly forecasts use `previsaoMensal` over active loans only, separate lender and partner shares, and exclude principal, late fees and payment history. Why: an all-paying scenario is potential monthly income, not an outstanding balance.
- Cross-row ownership is enforced by the `validar_dono_vinculos` trigger (loans, charges, payoffs, documents, client options must reference rows of the same `user_id`). Why: RLS checks only the row's own owner, not the IDs it points to.
- Future client-facing permissions (report interest, partial payment, prepayment) live in `opcoes_cliente`, one row per client or loan, all off by default; nothing reads them yet. Why: lender can toggle reversibly before any client portal exists.
- Payment history (`pagamentos` + `pagamento_partes`) is written only via SECURITY DEFINER SQL `registrar_pagamento_partes` / `estornar_pagamento` (called by `src/lib/pagamentos.functions.ts`), which enforce full period interest, amortization enabled + minimum, no payoff by amortization, and idempotency; reversals are negative mirror rows. Why: totals must never double count and clients cannot write payments directly. Screens still read the legacy `cobrancas_juros` fields until migration is approved.
- Interest basis per loan (`base_juros`) is set in proposals, Repasses and PDF import (import/Repasses may record 'not defined' = NULL), copied by `efetivar_formalizacao` and immutable via triggers; all period-interest and partner-split math goes through `jurosDoPeriodo`/`divisaoDoPeriodo` in `src/lib/baseJuros.ts` (principal parts from earlier months only; NULL base or NULL participation type keeps the legacy calculation), and partner shares count only periods paid in full. Why: contract terms must match charges, amortization only affects future periods, and existing contracts must not change.
