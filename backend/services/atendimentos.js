const { pool, one } = require('../db');
const { HttpError, nowStr } = require('../util');

const SELECT_AT = `SELECT atd.id, atd.pet_id, atd.cliente_id, atd.agendamento_id, atd.servico,
  atd.observacoes, atd.status, atd.inicio_em, atd.fim_em,
  p.nome AS pet_nome, p.especie AS pet_especie, p.raca AS pet_raca,
  c.nome AS tutor_nome, c.especial AS tutor_desconhecido,
  pc.id AS consumo_id, pk.id AS pacote_id, pk.nome AS pacote_nome
FROM atendimentos atd
JOIN pets p ON p.id = atd.pet_id
LEFT JOIN clientes c ON c.id = atd.cliente_id
LEFT JOIN pacote_consumos pc ON pc.atendimento_id = atd.id
LEFT JOIN pacotes pk ON pk.id = pc.pacote_id`;

async function buscarAtendimento(id) {
  const [rows] = await pool.query(`${SELECT_AT} WHERE atd.id = ?`, [id]);
  return rows[0] || null;
}

// Aplica uma nova situação a um agendamento e mantém o atendimento
// correspondente sincronizado. Deve ser chamada dentro de uma transação.
async function aplicarStatusAgendamento(conn, ag, status, pacoteId = null) {
  const { consumirPacote } = require('./pacotes');
  const at = await one(conn, 'SELECT * FROM atendimentos WHERE agendamento_id = ? FOR UPDATE', [ag.id]);

  if (status === 'em_andamento' || status === 'concluido') {
    if (!ag.pet_id) {
      throw new HttpError(400, 'Informe o pet no agendamento antes de iniciar ou concluir o atendimento.');
    }
    let atId;
    if (status === 'em_andamento') {
      if (at) {
        const reabrindo = at.status === 'cancelado';
        await conn.query(
          "UPDATE atendimentos SET status = 'em_andamento', fim_em = NULL, inicio_em = ? WHERE id = ?",
          [reabrindo ? nowStr() : at.inicio_em, at.id]
        );
        atId = at.id;
      } else {
        const pet = await one(conn, 'SELECT cliente_id FROM pets WHERE id = ?', [ag.pet_id]);
        const [r] = await conn.query(
          `INSERT INTO atendimentos (pet_id, cliente_id, agendamento_id, servico, status, inicio_em)
           VALUES (?, ?, ?, ?, 'em_andamento', ?)`,
          [ag.pet_id, pet.cliente_id, ag.id, ag.servico, nowStr()]
        );
        atId = r.insertId;
      }
    } else {
      const agora = nowStr();
      if (at) {
        await conn.query("UPDATE atendimentos SET status = 'concluido', fim_em = ? WHERE id = ?", [agora, at.id]);
        atId = at.id;
      } else {
        const pet = await one(conn, 'SELECT cliente_id FROM pets WHERE id = ?', [ag.pet_id]);
        const [r] = await conn.query(
          `INSERT INTO atendimentos (pet_id, cliente_id, agendamento_id, servico, status, inicio_em, fim_em)
           VALUES (?, ?, ?, ?, 'concluido', ?, ?)`,
          [ag.pet_id, pet.cliente_id, ag.id, ag.servico, agora, agora]
        );
        atId = r.insertId;
      }
      if (pacoteId) await consumirPacote(conn, pacoteId, atId);
    }
  } else if (at && at.status !== 'cancelado') {
    // agendado / cancelado / desmarcado: o atendimento deixa de valer e o consumo é estornado.
    await conn.query('DELETE FROM pacote_consumos WHERE atendimento_id = ?', [at.id]);
    await conn.query("UPDATE atendimentos SET status = 'cancelado' WHERE id = ?", [at.id]);
  }

  await conn.query('UPDATE agendamentos SET status = ? WHERE id = ?', [status, ag.id]);
}

module.exports = { SELECT_AT, buscarAtendimento, aplicarStatusAgendamento };
