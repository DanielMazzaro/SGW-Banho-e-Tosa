const path = require('path');
const express = require('express');
const config = require('./config');
const { initDatabase } = require('../database/init');
const { HttpError } = require('./util');
const { fecharPeriodos } = require('./services/fechamentos');
const { renovarTodos } = require('./services/ciclos');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/agendamentos', require('./routes/agendamentos'));
app.use('/api/atendimentos', require('./routes/atendimentos'));
app.use('/api/pacotes', require('./routes/pacotes'));
app.use('/api/financeiro', require('./routes/financeiro'));
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

app.use(express.static(path.join(__dirname, '..', 'frontend')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ erro: err.message, ...err.extra });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'Corpo da requisição inválido (JSON).' });
  }
  switch (err.errno) {
    case 1451: // linha referenciada por outras tabelas
      return res.status(409).json({
        erro: 'Não é possível excluir: existem registros vinculados (pets, agendamentos, atendimentos, pacotes ou receitas). Para preservar o histórico, desative o cadastro.',
        codigo: 'VINCULOS',
      });
    case 1452:
      return res.status(400).json({ erro: 'Cadastro relacionado não encontrado.' });
    case 1062:
      return res.status(409).json({ erro: 'Registro duplicado: esta operação já foi realizada.' });
    default:
  }
  if (['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ETIMEDOUT'].includes(err.code)) {
    return res.status(503).json({ erro: 'Banco de dados indisponível. Verifique se o MySQL está em execução.' });
  }
  console.error(err);
  return res.status(500).json({ erro: 'Erro interno do servidor.' });
});

(async () => {
  try {
    await initDatabase(); // idempotente: cria banco/tabelas e o cliente "Desconhecido" se faltarem
  } catch (err) {
    console.error('\nNão foi possível conectar/inicializar o MySQL:', err.message);
    console.error(`Verifique o arquivo .env (host ${config.db.host}:${config.db.port}, usuário "${config.db.user}").\n`);
    process.exit(1);
  }
  const url = `http://localhost:${config.port}`;
  // O iniciador (iniciar.bat) define ABRIR_NAVEGADOR=1 para abrir o sistema sozinho.
  const abrirNavegador = () => {
    if (process.env.ABRIR_NAVEGADOR !== '1') return;
    const { exec } = require('child_process');
    if (process.platform === 'win32') exec(`start "" "${url}"`);
    else if (process.platform === 'darwin') exec(`open "${url}"`);
    else exec(`xdg-open "${url}"`);
  };

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Sistema de Banho e Tosa rodando em ${url}`);
    console.log('Para encerrar o sistema, feche esta janela.');
    abrirNavegador();
    // Fechamentos semanais/mensais automáticos (idempotentes): ao iniciar e a cada hora.
    const fechar = () => renovarTodos().then(() => fecharPeriodos()).catch((e) => console.error('Fechamento financeiro:', e.message));
    fechar();
    setInterval(fechar, 60 * 60 * 1000);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      // Já está em execução (janela aberta antes): apenas abre o navegador.
      console.log(`O sistema já está em execução em ${url}. Abrindo o navegador...`);
      abrirNavegador();
      setTimeout(() => process.exit(0), 1500);
    } else {
      console.error('Falha ao iniciar o servidor:', err.message);
      process.exit(1);
    }
  });
})();
