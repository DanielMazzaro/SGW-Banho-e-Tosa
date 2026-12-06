const { pool, one } = require('../db');
const { HttpError, todayStr, addDays, nowStr, dateOrNull } = require('../util');

const CONSUMIDOS = (alias = 'pk') =>
  `(SELECT COUNT(*) FROM pacote_consumos pc WHERE pc.pacote_id = ${alias}.id)`;

// SELECT base de pacotes, já com utilizados/restantes/situação calculados.
// As datas inseridas na query são geradas pelo servidor (seguras).
function pacoteSelect() {
  const hoje = todayStr();
  const limiteVenc = addDays(hoje, 7);
  return `SELECT pk.*, c.nome AS cliente_nome, p.nome AS pet_nome,
    ${CONSUMIDOS()} AS utilizados,
    (pk.quantidade_total - ${CONSUMIDOS()}) AS restantes,
    CASE
      WHEN pk.cancelado = 1 THEN 'cancelado'
      WHEN ${CONSUMIDOS()} >= pk.quantidade_total THEN 'esgotado'
      WHEN pk.data_vencimento IS NOT NULL AND pk.data_vencimento < '${hoje}' THEN 'vencido'
      WHEN pk.data_vencimento IS NOT NULL AND pk.data_vencimento <= '${limiteVenc}' THEN 'vencendo'
      ELSE 'ativo'
    END AS situacao,
    r.id AS receita_id, r.status AS receita_status,
    r.data_prevista AS receita_data_prevista, r.data_pagamento AS receita_data_pagamento
  FROM pacotes pk
  JOIN clientes c ON c.id = pk.cliente_id
  JOIN pets p ON p.id = pk.pet_id
  LEFT JOIN receitas r ON r.pacote_id = pk.id`;
}

const UTILIZAVEIS = ['ativo', 'vencendo'];

// Anexa a cada linha (que tenha pet_id) o pacote utilizável do pet, se houver.
async function anexarPacotesAtivos(rows) {
  const petIds = [...new Set(rows.map((r) => r.pet_id).filter(Boolean))];
  rows.forEach((r) => { r.pacote_ativo = null; });
  if (!petIds.length) return rows;
  const [pacotes] = await pool.query(`${pacoteSelect()} WHERE pk.pet_id IN (?)`, [petIds]);
  const porPet = new Map();
  pacotes
    .filter((p) => UTILIZAVEIS.includes(p.situacao))
    .sort((a, b) => (a.data_vencimento || '9999-12-31').localeCompare(b.data_vencimento || '9999-12-31') || a.id - b.id)
    .forEach((p) => { if (!porPet.has(p.pet_id)) porPet.set(p.pet_id, p); });
  rows.forEach((r) => {
    const p = porPet.get(r.pet_id);
    if (p) {
      r.pacote_ativo = {
        id: p.id, nome: p.nome, restantes: p.restantes, quantidade_total: p.quantidade_total,
        data_vencimento: p.data_vencimento, situacao: p.situacao,
      };
    }
  });
  return rows;
}

// Registra o consumo de 1 serviço do pacote por um atendimento.
async function consumirPacote(conn, pacoteId, atendimentoId) {
  const pacote = await one(conn, 'SELECT * FROM pacotes WHERE id = ? FOR UPDATE', [pacoteId]);
  if (!pacote) throw new HttpError(404, 'Pacote não encontrado.');
  if (pacote.cancelado) throw new HttpError(400, 'Este pacote está cancelado.');
  if (pacote.data_vencimento && pacote.data_vencimento < todayStr()) {
    throw new HttpError(400, 'Este pacote está vencido.');
  }
  const at = await one(conn, 'SELECT * FROM atendimentos WHERE id = ? FOR UPDATE', [atendimentoId]);
  if (!at) throw new HttpError(404, 'Atendimento não encontrado.');
  if (at.status === 'cancelado') throw new HttpError(400, 'Não é possível usar pacote em atendimento cancelado.');
  if (at.pet_id !== pacote.pet_id) throw new HttpError(400, 'O pacote pertence a outro pet.');
  const ja = await one(conn, 'SELECT id FROM pacote_consumos WHERE atendimento_id = ?', [atendimentoId]);
  if (ja) throw new HttpError(409, 'Este atendimento já consumiu um serviço de pacote.');
  const usados = (await one(conn, 'SELECT COUNT(*) AS n FROM pacote_consumos WHERE pacote_id = ?', [pacoteId])).n;
  if (usados >= pacote.quantidade_total) throw new HttpError(400, 'O pacote não possui serviços restantes.');
  await conn.query(
    'INSERT INTO pacote_consumos (pacote_id, atendimento_id, consumido_em) VALUES (?, ?, ?)',
    [pacoteId, atendimentoId, nowStr()]
  );
}

// Cria a receita de um pacote (no máximo uma por pacote).
async function criarReceitaDoPacote(conn, pacoteId, opts = {}) {
  const pk = await one(conn, 'SELECT * FROM pacotes WHERE id = ? FOR UPDATE', [pacoteId]);
  if (!pk) throw new HttpError(404, 'Pacote não encontrado.');
  if (await one(conn, 'SELECT id FROM receitas WHERE pacote_id = ?', [pacoteId])) {
    throw new HttpError(409, 'Este pacote já possui uma receita registrada.');
  }
  if (!(pk.valor > 0)) {
    throw new HttpError(400, 'Informe um valor maior que zero no pacote para registrar a receita.');
  }
  const status = opts.status === 'pago' ? 'pago' : 'a_receber';
  const dataPagamento = status === 'pago' ? dateOrNull(opts.data_pagamento, 'Data de pagamento') || todayStr() : null;
  const dataPrevista = dateOrNull(opts.data_prevista, 'Data prevista');
  const [r] = await conn.query(
    `INSERT INTO receitas (descricao, cliente_id, pet_id, pacote_id, valor, data_registro, data_prevista, data_pagamento, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [`Pacote: ${pk.nome}`, pk.cliente_id, pk.pet_id, pk.id, pk.valor, todayStr(), dataPrevista, dataPagamento, status]
  );
  return r.insertId;
}

module.exports = { pacoteSelect, anexarPacotesAtivos, consumirPacote, criarReceitaDoPacote, UTILIZAVEIS };
