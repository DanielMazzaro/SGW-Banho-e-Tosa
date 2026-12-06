const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  dateStrings: true, // DATE/TIME/DATETIME chegam como texto (sem conversão de fuso)
  decimalNumbers: true, // DECIMAL chega como número
});

// Retorna a primeira linha do resultado (ou null).
async function one(conn, sql, params = []) {
  const [rows] = await conn.query(sql, params);
  return rows[0] || null;
}

async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignora */ }
    throw err;
  } finally {
    conn.release();
  }
}

async function idDesconhecido(conn = pool) {
  const row = await one(conn, 'SELECT id FROM clientes WHERE especial = 1 ORDER BY id LIMIT 1');
  if (!row) throw new Error('Cadastro "Desconhecido" não encontrado. Execute: npm run db:init');
  return row.id;
}

module.exports = { pool, one, withTransaction, idDesconhecido };
