const express = require('express');
const { pool, one, idDesconhecido } = require('../db');
const { HttpError, ah, str, intOrNull, dateOrNull, todayStr, like, limite } = require('../util');

const router = express.Router();

const SEXOS = ['macho', 'femea'];
const PORTES = ['pequeno', 'medio', 'grande', 'gigante'];

const BASE = `SELECT p.*, c.id AS tutor_id, c.nome AS tutor_nome, c.especial AS tutor_desconhecido, c.ativo AS tutor_ativo,
  (SELECT COUNT(*) FROM atendimentos a WHERE a.pet_id = p.id AND a.status = 'concluido') AS total_atendimentos,
  (SELECT MAX(a.inicio_em) FROM atendimentos a WHERE a.pet_id = p.id AND a.status = 'concluido') AS ultimo_atendimento
FROM pets p JOIN clientes c ON c.id = p.cliente_id`;

async function buscar(id) {
  const p = await one(pool, `${BASE} WHERE p.id = ?`, [id]);
  if (!p) throw new HttpError(404, 'Pet não encontrado.');
  return p;
}

async function lerCorpo(b) {
  const nome = str(b.nome, 100);
  if (!nome) throw new HttpError(400, 'Informe o nome do pet.');
  const sexo = str(b.sexo);
  if (sexo && !SEXOS.includes(sexo)) throw new HttpError(400, 'Sexo inválido.');
  const porte = str(b.porte);
  if (porte && !PORTES.includes(porte)) throw new HttpError(400, 'Porte inválido.');
  const nasc = dateOrNull(b.data_nascimento, 'Data de nascimento');
  if (nasc && nasc > todayStr()) throw new HttpError(400, 'A data de nascimento não pode ser futura.');

  let clienteId = intOrNull(b.cliente_id);
  if (!clienteId) {
    clienteId = await idDesconhecido(); // pet sem tutor identificado
  } else if (!(await one(pool, 'SELECT id FROM clientes WHERE id = ?', [clienteId]))) {
    throw new HttpError(400, 'O cliente informado não existe.');
  }
  return {
    cliente_id: clienteId,
    nome,
    especie: str(b.especie, 50),
    raca: str(b.raca, 80),
    sexo,
    data_nascimento: nasc,
    idade_aproximada: str(b.idade_aproximada, 40),
    porte,
    informacoes_adicionais: str(b.informacoes_adicionais, 5000),
    observacoes: str(b.observacoes, 5000),
  };
}

router.get('/', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.ativo === 'todos') { /* sem filtro */ } else where.push('p.ativo = 1');
  const q = str(req.query.q);
  if (q) { where.push('(p.nome LIKE ? OR c.nome LIKE ?)'); params.push(like(q), like(q)); }
  const clienteId = intOrNull(req.query.cliente_id);
  if (clienteId) { where.push('p.cliente_id = ?'); params.push(clienteId); }
  if (req.query.com_historico === '1') {
    where.push('EXISTS (SELECT 1 FROM atendimentos a WHERE a.pet_id = p.id)');
  }
  const [rows] = await pool.query(
    `${BASE} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.nome LIMIT ${limite(req.query.limit)}`,
    params
  );
  res.json(rows);
}));

router.get('/:id', ah(async (req, res) => {
  res.json(await buscar(intOrNull(req.params.id)));
}));

router.post('/', ah(async (req, res) => {
  const d = await lerCorpo(req.body);
  const [r] = await pool.query(
    `INSERT INTO pets (cliente_id, nome, especie, raca, sexo, data_nascimento, idade_aproximada, porte, informacoes_adicionais, observacoes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.cliente_id, d.nome, d.especie, d.raca, d.sexo, d.data_nascimento, d.idade_aproximada, d.porte, d.informacoes_adicionais, d.observacoes]
  );
  res.status(201).json(await buscar(r.insertId));
}));

router.put('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  await buscar(id);
  const d = await lerCorpo(req.body);
  await pool.query(
    `UPDATE pets SET cliente_id = ?, nome = ?, especie = ?, raca = ?, sexo = ?, data_nascimento = ?,
       idade_aproximada = ?, porte = ?, informacoes_adicionais = ?, observacoes = ? WHERE id = ?`,
    [d.cliente_id, d.nome, d.especie, d.raca, d.sexo, d.data_nascimento, d.idade_aproximada, d.porte, d.informacoes_adicionais, d.observacoes, id]
  );
  res.json(await buscar(id));
}));

router.patch('/:id/ativo', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  await buscar(id);
  await pool.query('UPDATE pets SET ativo = ? WHERE id = ?', [req.body.ativo ? 1 : 0, id]);
  res.json(await buscar(id));
}));

router.delete('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  await buscar(id);
  // Pets com agendamentos, atendimentos, pacotes ou receitas não podem ser excluídos (409 / VINCULOS).
  await pool.query('DELETE FROM pets WHERE id = ?', [id]);
  res.json({ ok: true });
}));

module.exports = router;
