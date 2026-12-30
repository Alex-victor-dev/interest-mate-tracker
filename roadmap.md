- [ ] Flag de teste em clientes/empréstimos (fora dos totais, etiqueta TESTE)
- [ ] Editar/dispensar cobrança em aberto sem recriar automaticamente

- [x] Acordos: simulação SAC, confirmação protegida, histórico, acompanhamento e recebimentos parciais
- [x] Testes dos cálculos e das proteções compartilhadas; simulação verificada no painel e no celular
- [x] Confirmação, recebimentos parciais e quitação exercitados com dados fictícios em PostgreSQL isolado, sem operações na base real

- [x] Montante negociado manualmente com composição e conferência antes de confirmar

- [x] Unir contratos do mesmo cliente em um acordo com validação individual e histórico por origem
- [x] Seleção múltipla e recálculo verificados no painel e celular, sem confirmar acordos reais

- [x] Acordos com sócio: taxa negociável, capital proporcional, detalhamento e leitura protegida
- [x] Verificar simulação no painel e cálculos/segurança em ambiente fictício isolado

- [x] Antecipação: configuração por cliente, lembretes manuais e baixa com desconto separado
- [x] Verificar regras de antecipação e telas sem gravar pagamentos reais

- [x] Primeira cobrança sempre no mês seguinte; corrigir dezembro do Erivelto
- [x] Edição protegida de data e dia de vencimento; 178 testes e tela verificados

- [x] Formalização sem GOV.BR: aceite pelo link, anexos por tipo (RG/CNH e endereço obrigatórios) e aprovação direta
- [x] Anexar documentos na ficha do cliente
- [x] Selfie com documento e localização obrigatória no link; distância automática até o endereço (limite 50 m)
- [ ] Lançar empréstimo por promissória assinada: foto pela câmera, leitura automática e cálculo "500 para 600"
- [ ] Conferir no navegador o novo link do cliente e o anexo na ficha (não exercitado com dados reais)
