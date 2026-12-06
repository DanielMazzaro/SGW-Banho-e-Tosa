# Sistema de Banho e Tosa

Sistema web para organizar a agenda diária, os pacotes recorrentes, o histórico de atendimentos e a receita
dos atendimentos comuns. Node.js + Express no backend, MySQL como banco, HTML/CSS/JavaScript no frontend.

## Como usar no dia a dia (Windows)

1. Instale o **Node.js (LTS)** e o **MySQL** (ou XAMPP).
2. Dê dois cliques em **`criar-atalho.bat`** (uma vez só): cria o ícone "Banho e Tosa" na Área de Trabalho e,
   se você quiser, faz o sistema iniciar com o Windows.
3. Abra o ícone **Banho e Tosa**. Ele liga o MySQL (se preciso), inicia o sistema e abre o navegador.
   Na primeira vez instala os componentes e pede a senha do MySQL.
4. Para encerrar, feche a janela do iniciador. Não precisa do VS Code.

Execução manual: `npm install`, copiar `.env.example` para `.env`, `npm start` e abrir http://localhost:3000.

## Páginas

- **Início:** data do dia em destaque, resumo, lembretes de cobrança de banho extra, pets do dia e próximos agendamentos.
- **Agenda:** *Agenda diária* (slide verde com setas para qualquer dia) e *Agenda semanal*.
  Agendamento comum: nome do cliente, nome do pet, raça, serviços e preço, sem cadastro prévio.
- **Atendimentos e Histórico:** somente consulta, dia a dia, no mesmo padrão visual da Agenda.
- **Controle de Pacotes:** "Cadastrar Cliente" cria cliente, pet e pacote; os agendamentos de cada mês são gerados e renovados sozinhos.
- **Financeiro:** total geral estimado, receita dos atendimentos comuns, receita de pacotes e histórico mensal.

## Regras importantes

- **Serviços:** Banho, Tosa, Tosa higiênica, Hidratação, Limpeza de ouvidos e Banho terapêutico.
  **Todo atendimento inclui Banho** (validado na tela e no servidor).
- **Pacotes (ciclos mensais):** informa-se a data de início (obrigatória); não existe mais data de vencimento digitada.
  Cada ciclo vai de início + N meses até início + N+1 meses − 1 dia. As sessões do ciclo são geradas automaticamente e,
  ao virar o mês, o pacote **renova sozinho** (ao iniciar o sistema, a cada hora e ao abrir Agenda/Pacotes/Início) até ser
  **encerrado**. "Toda semana" usa o dia escolhido de 7 em 7 dias; "A cada 15 dias" usa o mesmo dia da semana de 14 em 14
  (âncora na primeira ocorrência, a alternância continua entre os meses). `UNIQUE (pacote_id, data)` impede duplicatas.
- **Banho extra:** o preço cobre 4 banhos/mês (semanal) ou 2 (quinzenal). Se o ciclo tiver mais, cobra-se por banho
  excedente preço ÷ 4 (semanal) ou preço ÷ 2 (quinzenal). Ex.: R$ 200 semanal com 5 banhos = R$ 250. Aparece um lembrete
  no Início e na lista de pacotes. Sessões canceladas/desmarcadas não contam.
- **Pagamento:** um botão **Pago** por mês (ciclo). Meses anteriores não pagos ficam "atrasados" e podem ser marcados na
  consulta do pacote. Encerrar remove só as sessões futuras "agendado"; histórico e pagamentos permanecem.
- **Receita dos comuns:** só entra um atendimento comum **concluído** cuja data **já passou** (dia 13 entra a partir do dia 14).
  Futuros e o dia de hoje nunca contam; sessões de pacote nunca entram. Cada atendimento é contado uma vez
  (`agendamentos.fechamento_id`). A semana (segunda a domingo; semanas entre dois meses são divididas) fecha depois que termina
  **e só se não houver atendimento de dias anteriores ainda "agendado/em andamento"** (o Financeiro avisa e leva à Agenda).
  Fechamentos são fixos; períodos fechados não aceitam novos atendimentos.
- **Receita de pacotes:** recebido (no mês da data do pagamento) e a receber, calculada ao vivo. O **total geral estimado**
  = comuns + pacotes já recebidos (não inclui o a receber).
- Sem login/usuários, sem despesas, sem backup automático.

## Atualização de uma versão anterior

Ao iniciar, o sistema aplica as migrações automaticamente (`database/migrate.js`), **sem apagar dados**: acrescenta
colunas, copia nomes de clientes/pets para os agendamentos e atendimentos antigos e preserva todas as tabelas.
Pacotes antigos (por quantidade de serviços) continuam na lista como "Pacote antigo" e podem ser convertidos editando-os.

## Estrutura

```
iniciar.bat / criar-atalho.bat   iniciador de um clique (Windows)
database/schema.sql, migrate.js, init.js
backend/   API REST (routes/, services/recorrencia.js, ciclos.js, fechamentos.js, receitaPacotes.js, servicos.js)
frontend/  páginas, CSS e JS (servidos pelo backend)
scripts/configurar.js            configuração inicial (.env)
```
