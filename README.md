# Juros em Dia

Crie um aplicativo web de controle de empréstimos pessoais com juros mensais e prazo indeterminado, com as seguintes características:

ENTIDADES:
- Cliente: nome, telefone, observações
- Empréstimo: cliente vinculado, valor principal, taxa de juros mensal (%), data do empréstimo, dia do mês de vencimento do juros, status (ativo ou quitado), data de quitação
- Cobrança de Juros: uma por mês por empréstimo ativo, com mês de referência, valor previsto (principal x taxa), data de vencimento, valor pago, data de pagamento e status (pendente, pago, atrasado)
- Quitação: evento que encerra um empréstimo, registrando data e valor do principal pago

REGRA DE NEGÓCIO IMPORTANTE:
O cliente paga apenas os juros todo mês, por tempo indeterminado. O valor principal não é amortizado mês a mês, ele fica em aberto até o cliente decidir quitar a dívida de uma vez. Enquanto o empréstimo estiver ativo, o sistema deve gerar automaticamente uma nova cobrança de juros a cada mês (valor = principal x taxa mensal), com vencimento no dia configurado. Não existe pagamento proporcional (pró-rata): se o cliente quitar antes do vencimento do mês, ele paga o valor cheio do juros combinado daquele mês mesmo assim. Quando o usuário registra a "quitação", o empréstimo passa para status quitado, a cobrança de juros do mês corrente é marcada como paga no valor cheio, e nenhuma cobrança futura é gerada.

FUNCIONALIDADES:
- Cadastro, edição e exclusão de clientes
- Cadastro de empréstimos vinculados a um cliente
- Geração automática das cobranças mensais de juros para empréstimos ativos
- Registro de pagamento de juros de cada mês
- Registro de quitação do empréstimo (baixa o principal, encerra o empréstimo)
- Atualização automática do status da cobrança (pendente/pago/atrasado) com base na data atual
- Dashboard inicial mostrando: total de principal emprestado ativo, total de juros recebidos no mês, total de juros previstos no mês, total em atraso, próximos vencimentos e um gráfico de juros recebidos por mês
- Lista de clientes com total de principal emprestado e juros recebidos por cliente
- Lista de empréstimos filtrável por status (ativo/quitado) e por atraso

DESIGN:
- Interface limpa, estilo painel financeiro, cores neutras com destaque em vermelho para atrasos e verde para pagos
- Responsivo (funcionar bem em celular)

Use um banco de dados simples (pode ser local/embutido) para persistir os dados de clientes, empréstimos, cobranças de juros e quitações.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://interest-mate-tracker.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/67d9602f-fab4-4fdd-895f-d51728dbfd36).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
