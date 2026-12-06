const express = require('express');
const { pool } = require('../db');
const { HttpError, ah, str, intOrNull, dateOrNull, timeOrNull, money, todayStr } = require('../util');
const { validarServicos } = require('../servicos');
const { listarAgendamentos, buscarAgendamento } = require('../services/agendamentos');
const { garantirRenovacao } = require('../services/ciclos');
const { dataEmPeriodoFechado } = require('../services/fechamentos');

const MSG_FECHADO = 'Este período financeiro já foi fechado e não aceita novos atendimentos.';

const router = express.Router();
const STATUS = ['agendado', 'em_andamento', 'concluido', 'cancelado', 'desmarcado'];

// Agendamento comum: dados digitados direto, sem cadastro prévio. Só o banho é obrigatório.
function lerComum(b) {
  const preco = b.preco === undefined || b.preco === null || b.preco === '' ? null : money(b.preco, 'Preço');
  return {
    cliente_nome: str(b.cliente_nome, 150),
    pet_nome: str(b.pet_nome, 100),
    raca: str(b.raca, 80),
    servicos: validarServicos(b.servicos),
    preco,
    data_agendamento: dateOrNull(b.data_agendamento) || todayStr(),
    horario: timeOrNull(b.horario),
    observacoes: str(b.observacoes, 5000),
  };
}

router.get('/', ah(async (req, res) => {
  await garantirRenovacao();
  const where = [];
  const params = [];
  const data = dateOrNull(req.query.data);
  const de = dateOrNull(req.query.de);
  const ate = dateOrNull(req.query.ate);
  if (data) { where.push('a.data_agendamento = ?'); params.push(data); }
  if (de) { where.push('a.data_agendamento >= ?'); params.push(de); }
  if (ate) { where.push('a.data_agendamento <= ?'); params.push(ate); }
  if (req.query.status) {
    if (!STATUS.includes(req.query.status)) throw new HttpError(400, 'Situação inválida.');
    where.push('a.status = ?'); params.push(req.query.status);
  }
  res.json(await listarAgendamentos(where.length ? `WHERE ${where.join(' AND ')}` : '', params, undefined, 1000));
}));

router.get('/:id', ah(async (req, res) => {
  const ag = await buscarAgendamento(intOrNull(req.params.id));
  if (!ag) throw new HttpError(404, 'Agendamento não encontrado.');
  res.json(ag);
}));

router.post('/', ah(async (req, res) => {
  const d = lerComum(req.body);
  if (d.data_agendamento < todayStr() && await dataEmPeriodoFechado(d.data_agendamento)) throw new HttpError(409, MSG_FECHADO);
  const [r] = await pool.query(
    `INSERT INTO agendamentos (tipo, cliente_nome, pet_nome, raca, servicos, servico, preco, data_agendamento, horario, observacoes)
     VALUES ('comum', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.cliente_nome, d.pet_nome, d.raca, d.servicos, d.servicos, d.preco, d.data_agendamento, d.horario, d.observacoes]);
  res.status(201).json(await buscarAgendamento(r.insertId));
}));

router.put('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const atual = await buscarAgendamento(id);
  if (!atual) throw new HttpError(404, 'Agendamento não encontrado.');
  if (atual.tipo === 'pacote') {
    // Sessões de pacote só aceitam horário/observações; o resto vem do cadastro do pacote.
    await pool.query('UPDATE agendamentos SET horario = ?, observacoes = ? WHERE id = ?',
      [timeOrNull(req.body.horario), str(req.body.observacoes, 5000), id]);
  } else {
    const d = lerComum(req.body);
    if (d.data_agendamento !== atual.data_agendamento && d.data_agendamento < todayStr() && await dataEmPeriodoFechado(d.data_agendamento)) throw new HttpError(409, MSG_FECHADO);
    await pool.query(
      `UPDATE agendamentos SET cliente_nome = ?, pet_nome = ?, raca = ?, servicos = ?, servico = ?, preco = ?,
         data_agendamento = ?, horario = ?, observacoes = ? WHERE id = ?`,
      [d.cliente_nome, d.pet_nome, d.raca, d.servicos, d.servicos, d.preco, d.data_agendamento, d.horario, d.observacoes, id]);
  }
  res.json(await buscarAgendamento(id));
}));

router.patch('/:id/status', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  if (!STATUS.includes(req.body.status)) throw new HttpError(400, 'Situação inválida.');
  const atual = await buscarAgendamento(id);
  if (atual && atual.tipo === 'comum' && req.body.status === 'concluido' && atual.status !== 'concluido'
      && atual.data_agendamento < todayStr() && await dataEmPeriodoFechado(atual.data_agendamento)) {
    throw new HttpError(409, MSG_FECHADO);
  }
  const [r] = await pool.query('UPDATE agendamentos SET status = ? WHERE id = ?', [req.body.status, id]);
  if (!r.affectedRows) throw new HttpError(404, 'Agendamento não encontrado.');
  res.json(await buscarAgendamento(id));
}));

router.patch('/:id/presente', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const [r] = await pool.query('UPDATE agendamentos SET presente = ? WHERE id = ?', [req.body.presente ? 1 : 0, id]);
  if (!r.affectedRows) throw new HttpError(404, 'Agendamento não encontrado.');
  res.json(await buscarAgendamento(id));
}));

router.delete('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const ag = await buscarAgendamento(id);
  if (!ag) throw new HttpError(404, 'Agendamento não encontrado.');
  if (ag.tipo === 'pacote') {
    throw new HttpError(409, 'Sessão de pacote não pode ser excluída. Cancele ou desmarque a sessão, ou edite o pacote.');
  }
  if (ag.data_agendamento && ag.data_agendamento < todayStr()) {
    throw new HttpError(409, 'Agendamentos de dias anteriores fazem parte do histórico. Marque como cancelado em vez de excluir.');
  }
  await pool.query('DELETE FROM agendamentos WHERE id = ?', [id]);
  res.json({ ok: true });
}));

module.exports = router;
