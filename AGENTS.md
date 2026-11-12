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
