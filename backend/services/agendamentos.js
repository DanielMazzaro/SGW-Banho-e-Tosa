const { pool } = require('../db');

// Agendamentos comuns guardam os dados digitados direto (cliente_nome, pet_nome, raca...);
// sessões de pacote copiam esses dados do cadastro do pacote.
const SELECT_AG = `SELECT a.id, a.tipo, a.pacote_id, a.data_agendamento, a.horario,
  COALESCE(a.servicos, a.servico) AS servicos, a.preco, a.observacoes, a.status, a.presente,
  a.cliente_nome, a.pet_nome, a.raca,
  pk.nome AS pacote_nome, pk.frequencia AS pacote_frequencia
FROM agendamentos a LEFT JOIN pacotes pk ON pk.id = a.pacote_id`;

const ORDEM_PADRAO = 'ORDER BY a.data_agendamento IS NULL, a.data_agendamento, a.horario IS NULL, a.horario, a.id';

async function listarAgendamentos(where = '', params = [], ordem = ORDEM_PADRAO, limite = null) {
  const lim = limite ? `LIMIT ${Number(limite)}` : '';
  const [rows] = await pool.query(`${SELECT_AG} ${where} ${ordem} ${lim}`, params);
  return rows;
}

async function buscarAgendamento(id) {
  const rows = await listarAgendamentos('WHERE a.id = ?', [id]);
  return rows[0] || null;
}

function listarPetsDoDia(data) {
  return listarAgendamentos(
    "WHERE a.data_agendamento = ? AND a.status <> 'desmarcado'", [data],
    'ORDER BY a.horario IS NULL, a.horario, a.id');
}

module.exports = { listarAgendamentos, buscarAgendamento, listarPetsDoDia };
