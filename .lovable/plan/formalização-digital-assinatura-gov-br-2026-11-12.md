# Formalização Digital (assinatura GOV.BR)

## O que muda para você
Novo item no menu: **Formalização**, com abas Nova, Pendentes, Concluídas e Histórico. Nada do que já funciona (Painel, Clientes, Importar, Empréstimos, juros) é alterado.

## Fluxo
1. **Você cria a proposta**: valor, taxa, periodicidade (mensal), data de início, vencimento, condições e validade do link (ex.: 7 dias). Seus dados de credor ficam salvos uma vez em "Meus dados de credor".
2. **Gerar link**: link exclusivo com código seguro; botões Copiar e Enviar pelo WhatsApp (mensagem pronta).
3. **Página do cliente (sem login, feita para celular)**: mostra credor, valores e condições (somente leitura). Formulário: nome, CPF, RG, nascimento, telefone, e-mail, endereço, CEP, anexo do documento de identidade. Validação de CPF/telefone. Progresso salvo automaticamente.
4. **Gerar minha promissória**: PDF profissional (nota promissória com valor por extenso, juros, datas, local, identificador único e dois campos de assinatura). Cliente vê o PDF completo.
5. **Assinatura do cliente pelo GOV.BR**: o cliente baixa o PDF, assina no site oficial do GOV.BR (instruções passo a passo na tela) e envia o arquivo assinado de volta. Status: Aguardando revisão.
6. **Sua revisão**: você vê dados, anexos, PDF assinado e condições; aprova ou rejeita. Ao aprovar, baixa o PDF, assina no GOV.BR e envia. A validade das assinaturas é conferida por você no validador oficial (validar.iti.gov.br) — link na tela.
7. **Efetivar empréstimo** (só após as duas assinaturas): reaproveita o cliente pelo CPF ou cria um novo, cria o empréstimo, vincula o PDF final e a cobrança de juros passa a ser gerada pelas regras atuais. Clicar duas vezes não duplica nada. Nenhum pagamento é registrado automaticamente.

Aviso no app: a taxa informada não é validada juridicamente pelo sistema; confira os limites legais.

## Status e histórico
Link gerado → Aguardando preenchimento → Aguardando assinatura do cliente → Aguardando sua revisão → Aguardando sua assinatura → Concluído (ou Rejeitado / Expirado / Cancelado). Cada mudança fica numa linha do tempo com data, hora, quem fez e IP do cliente. Lista com busca por nome, CPF e status; aviso de novas formalizações no menu.

## Etapas (validando cada uma)
1. Banco + proposta + link + WhatsApp.
2. Página pública do cliente com formulário e anexos.
3. Geração do PDF.
4. Envio/recebimento dos PDFs assinados e revisão.
5. Efetivação no cadastro + linha do tempo.

## Detalhes técnicos
- Tabelas novas: `credor_perfil` (1 por usuário), `formalizacoes` (proposta imutável após gerar link, token guardado só como hash SHA-256, expira_em, status, dados do cliente, caminhos dos PDFs, emprestimo_id único para idempotência), `formalizacao_eventos` (auditoria). RLS por `user_id`; cliente público não acessa tabelas diretamente.
- Acesso público via server functions que validam token + expiração + status no servidor e usam o cliente admin só após essa verificação; valores da proposta nunca são aceitos do cliente.
- Arquivos no bucket privado `documentos` em `{uid}/formalizacoes/{id}/...`; downloads por link temporário.
- PDF gerado com `pdf-lib` (grátis). Verificação básica de que o PDF enviado contém assinatura digital (`/ByteRange`), sem afirmar validade jurídica.
- Efetivação em função SQL transacional (`efetivar_formalizacao`) reaproveitando cliente por CPF.
- LGPD: anexos de identidade apagados opcionalmente após conclusão; exclusão de formalizações rejeitadas/expiradas.
