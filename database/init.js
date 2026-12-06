// Cria o banco (se necessário) e executa database/schema.sql.
// Uso: npm run db:init   (também é chamado automaticamente ao iniciar o servidor)
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('../backend/config');
const { migrar } = require('./migrate');

async function initDatabase() {
  const { host, port, user, password, database } = config.db;
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    throw new Error('DB_NAME inválido: use apenas letras, números e "_".');
  }
  const conn = await mysql.createConnection({
    host, port, user, password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.query(`USE \`${database}\``);
    const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await conn.query(sql);
    await migrar(conn);
  } finally {
    await conn.end();
  }
}

module.exports = { initDatabase };

if (require.main === module) {
  initDatabase()
    .then(() => {
      console.log(`Banco de dados "${config.db.database}" pronto.`);
    })
    .catch((err) => {
      console.error('Falha ao inicializar o banco de dados:', err.message);
      process.exit(1);
    });
}
