// Histórico de atendimentos: SOMENTE consulta, organizada por dia.
const express = require('express');
const { pool } = require('../db');
const { ah, dateOrNull, todayStr } = require('../util');

const router = express.Router();

// Atendimentos de um dia = agendamentos do dia não cancelados/desmarcados (até hoje),
// mais atendimentos antigos (v1) registrados sem agendamento.
router.get('/', ah(async (req, res) => {
  const hoje = todayStr();
  const data = dateOrNull(req.query.data) || hoje;
  if (data > hoje) return res.json([]);
  const [rows] = await pool.query(
    `SELECT * FROM (
       SELECT a.id, a.tipo, a.data_agendamento AS data, a.cliente_nome, a.pet_nome, a.raca,
              COALESCE(a.servicos, a.servico) AS servicos, a.preco, a.status, pk.nome AS pacote_nome
       FROM agendamentos a LEFT JOIN pacotes pk ON pk.id = a.pacote_id
       WHERE a.data_agendamento = ? AND a.status NOT IN ('cancelado','desmarcado')
       UNION ALL
       SELECT t.id, t.tipo, t.data_atendimento, t.cliente_nome, t.pet_nome, t.raca,
              COALESCE(t.servicos, t.servico), t.preco, t.status, pk2.nome
       FROM atendimentos t LEFT JOIN pacotes pk2 ON pk2.id = t.pacote_id
       WHERE t.agendamento_id IS NULL AND t.data_atendimento = ? AND t.status <> 'cancelado'
     ) x ORDER BY x.pet_nome IS NULL, x.pet_nome, x.id`,
    [data, data]);
  return res.json(rows);
}));

module.exports = router;
