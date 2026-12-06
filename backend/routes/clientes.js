const express = require('express');
const { pool, one } = require('../db');
const { HttpError, ah, str, intOrNull, telefoneOrNull, like, limite } = require('../util');

const router = express.Router();

function lerCorpo(b) {
  const nome = str(b.nome, 150);
  if (!nome || nome.length < 2) throw new HttpError(400, 'Informe o nome completo do cliente.');
  return {
    nome,
    telefone: telefoneOrNull(b.telefone),
    endereco: str(b.endereco, 255),
    observacoes: str(b.observacoes, 5000),
  };
}

async function buscar(id) {
  const c = await one(
    pool,
    `SELECT c.*, (SELECT COUNT(*) FROM pets p WHERE p.cliente_id = c.id AND p.ativo = 1) AS total_pets
     FROM clientes c WHERE c.id = ?`,
    [id]
  );
  if (!c) throw new HttpError(404, 'Cliente não encontrado.');
  return c;
}

router.get('/', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.inativos !== '1') where.push('c.ativo = 1');
  const q = str(req.query.q);
  if (q) { where.push('c.nome LIKE ?'); params.push(like(q)); }
  const [rows] = await pool.query(
    `SELECT c.*, (SELECT COUNT(*) FROM pets p WHERE p.cliente_id = c.id AND p.ativo = 1) AS total_pets
     FROM clientes c ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY c.nome LIMIT ${limite(req.query.limit)}`,
    params
  );
  res.json(rows);
}));

router.get('/:id', ah(async (req, res) => {
  const cliente = await buscar(intOrNull(req.params.id));
  const [pets] = await pool.query(
    `SELECT p.*, (SELECT COUNT(*) FROM atendimentos a WHERE a.pet_id = p.id AND a.status = 'concluido') AS total_atendimentos
     FROM pets p WHERE p.cliente_id = ? ORDER BY p.ativo DESC, p.nome`,
    [cliente.id]
  );
  res.json({ ...cliente, pets });
}));

router.post('/', ah(async (req, res) => {
  const d = lerCorpo(req.body);
  const [r] = await pool.query(
    'INSERT INTO clientes (nome, telefone, endereco, observacoes) VALUES (?, ?, ?, ?)',
    [d.nome, d.telefone, d.endereco, d.observacoes]
  );
  res.status(201).json(await buscar(r.insertId));
}));

router.put('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const atual = await buscar(id);
  const d = lerCorpo(req.body);
  if (atual.especial) d.nome = atual.nome; // o nome do cadastro especial não pode mudar
  await pool.query(
    'UPDATE clientes SET nome = ?, telefone = ?, endereco = ?, observacoes = ? WHERE id = ?',
    [d.nome, d.telefone, d.endereco, d.observacoes, id]
  );
  res.json(await buscar(id));
}));

router.patch('/:id/ativo', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const c = await buscar(id);
  if (c.especial) throw new HttpError(403, 'O cadastro "Desconhecido" não pode ser desativado.');
  const ativo = req.body.ativo ? 1 : 0;
  if (!ativo && c.total_pets > 0) {
    throw new HttpError(409, 'Este cliente possui pets ativos. Desative ou transfira os pets antes de desativá-lo.');
  }
  await pool.query('UPDATE clientes SET ativo = ? WHERE id = ?', [ativo, id]);
  res.json(await buscar(id));
}));

router.delete('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const c = await buscar(id);
  if (c.especial) throw new HttpError(403, 'O cadastro "Desconhecido" não pode ser excluído.');
  // Se houver pets, agendamentos, pacotes ou receitas vinculados, o MySQL recusa
  // (ON DELETE RESTRICT) e o erro é devolvido como 409 / VINCULOS.
  await pool.query('DELETE FROM clientes WHERE id = ?', [id]);
  res.json({ ok: true });
}));

module.exports = router;
