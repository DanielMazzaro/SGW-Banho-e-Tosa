const express = require('express');
const { pool, one, withTransaction } = require('../db');
const { HttpError, ah, str, intOrNull, dateOrNull, money, todayStr, like, limite } = require('../util');
const { validarServicos } = require('../servicos');
const { sincronizarSessoes } = require('../services/recorrencia');
const { cicloIntervalo, carregarCiclos, resumirCiclos, renovarPacote, garantirRenovacao, pagarCiclo } = require('../services/ciclos');

const router = express.Router();
const FREQ = { semanal: 'Semanal', quinzenal: 'A cada 15 dias' };

const SELECT = `SELECT pk.id, pk.cliente_id, pk.pet_id, pk.nome, pk.servicos, pk.frequencia, pk.dia_semana, pk.valor,
    pk.data_contratacao AS data_inicio, pk.data_vencimento, pk.data_ultima_renovacao, pk.encerrado, pk.pago, pk.data_pagamento, pk.observacoes,
    c.nome AS cliente_nome, c.endereco, pt.nome AS pet_nome, pt.raca,
    (SELECT COUNT(*) FROM agendamentos a WHERE a.pacote_id = pk.id) AS sessoes_total,
    (SELECT COUNT(*) FROM agendamentos a WHERE a.pacote_id = pk.id AND a.status = 'concluido') AS sessoes_concluidas
  FROM pacotes pk
  JOIN clientes c ON c.id = pk.cliente_id
  JOIN pets pt ON pt.id = pk.pet_id`;

// Acrescenta ciclo atual, valores em atraso e situação (ativo / encerrado / legado).
function enriquecer(p, ciclos) {
  const legado = !p.frequencia;
  const r = legado ? { ciclo_atual: null, atrasados: { qtd: 0, valor: 0 } } : resumirCiclos(ciclos || []);
  const atual = r.ciclo_atual;
  return {
    ...p, encerrado: !!p.encerrado, pago: legado ? !!p.pago : !!(atual && atual.pago),
    legado, situacao: p.encerrado ? 'encerrado' : (legado ? 'legado' : 'ativo'),
    ciclo_atual: atual, atrasados: r.atrasados,
    valor_mes: atual ? atual.valor_total : p.valor,
  };
}

async function buscar(id, conn = pool) {
  const p = await one(conn, `${SELECT} WHERE pk.id = ? AND pk.excluido = 0`, [id]);
  if (!p) throw new HttpError(404, 'Pacote não encontrado.');
  const mapa = await carregarCiclos(conn, [p.id]);
  const ciclos = mapa.get(p.id) || [];
  return { ...enriquecer(p, ciclos), ciclos };
}

// Todos os campos são obrigatórios, exceto endereço e raça. A data de início só é lida na criação.
function lerCorpo(b, criar) {
  const cliente = str(b.cliente_nome, 150);
  if (!cliente) throw new HttpError(400, 'Informe o nome do cliente.');
  const pet = str(b.pet_nome, 100);
  if (!pet) throw new HttpError(400, 'Informe o nome do pet.');
  const frequencia = b.frequencia;
  if (!FREQ[frequencia]) throw new HttpError(400, 'Selecione o tipo de pacote (toda semana ou a cada 15 dias).');
  if (b.dia_semana === undefined || b.dia_semana === null || b.dia_semana === '') throw new HttpError(400, 'Selecione o dia da semana.');
  const dia = Number(b.dia_semana);
  if (!Number.isInteger(dia) || dia < 0 || dia > 6) throw new HttpError(400, 'Dia da semana inválido.');
  let inicio = null;
  if (criar) {
    inicio = dateOrNull(b.data_inicio, 'Data de início');
    if (!inicio) throw new HttpError(400, 'Informe a data de início do pacote.');
  }
  const servicos = validarServicos(b.servicos);
  return {
    cliente_nome: cliente, endereco: str(b.endereco, 255), pet_nome: pet, raca: str(b.raca, 80),
    servicos, frequencia, dia_semana: dia, valor: money(b.valor, 'Preço'), data_inicio: inicio,
    nome: `${FREQ[frequencia]} - ${servicos}`,
  };
}

router.get('/', ah(async (req, res) => {
  await garantirRenovacao();
  const where = ['pk.excluido = 0'];
  const params = [];
  const q = str(req.query.q);
  if (q) { where.push('(c.nome LIKE ? OR pt.nome LIKE ?)'); params.push(like(q), like(q)); }
  const [rows] = await pool.query(
    `${SELECT} WHERE ${where.join(' AND ')} ORDER BY pk.encerrado, pk.id DESC LIMIT ${limite(req.query.limit, 300, 1000)}`, params);
  const mapa = await carregarCiclos(pool, rows.map((r) => r.id));
  let lista = rows.map((r) => enriquecer(r, mapa.get(r.id)));
  if (req.query.pagamento === 'pago') lista = lista.filter((p) => p.pago);
  if (req.query.pagamento === 'pendente') lista = lista.filter((p) => !p.pago);
  if (req.query.situacao) lista = lista.filter((p) => p.situacao === req.query.situacao);
  res.json(lista);
}));

router.get('/:id', ah(async (req, res) => {
  const pacote = await buscar(intOrNull(req.params.id));
  const [sessoes] = await pool.query(
    'SELECT id, data_agendamento, status FROM agendamentos WHERE pacote_id = ? ORDER BY data_agendamento LIMIT 400', [pacote.id]);
  res.json({ ...pacote, sessoes });
}));

// Cadastrar cliente + pet + pacote. Gera o ciclo 1 (1 mês a partir do início) e suas sessões.
// Reaproveita cliente (mesmo nome) e pet (mesmo nome do mesmo cliente) já existentes, evitando duplicar.
router.post('/', ah(async (req, res) => {
  const d = lerCorpo(req.body, true);
  const resultado = await withTransaction(async (conn) => {
    let cli = await one(conn, 'SELECT id FROM clientes WHERE nome = ? AND especial = 0 AND ativo = 1 ORDER BY id LIMIT 1', [d.cliente_nome]);
    if (cli) {
      if (d.endereco) await conn.query('UPDATE clientes SET endereco = ? WHERE id = ?', [d.endereco, cli.id]);
    } else {
      const [r] = await conn.query('INSERT INTO clientes (nome, endereco) VALUES (?, ?)', [d.cliente_nome, d.endereco]);
      cli = { id: r.insertId };
    }
    let pet = await one(conn, 'SELECT id FROM pets WHERE cliente_id = ? AND nome = ? AND ativo = 1 ORDER BY id LIMIT 1', [cli.id, d.pet_nome]);
    if (pet) {
      if (d.raca) await conn.query('UPDATE pets SET raca = ? WHERE id = ?', [d.raca, pet.id]);
    } else {
      const [r] = await conn.query('INSERT INTO pets (cliente_id, nome, raca) VALUES (?, ?, ?)', [cli.id, d.pet_nome, d.raca]);
      pet = { id: r.insertId };
    }
    const [r] = await conn.query(
      `INSERT INTO pacotes (cliente_id, pet_id, nome, quantidade_total, data_contratacao, data_vencimento, valor, servicos, frequencia, dia_semana)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
      [cli.id, pet.id, d.nome, d.data_inicio, cicloIntervalo(d.data_inicio, 0).fim, d.valor, d.servicos, d.frequencia, d.dia_semana]);
    const ren = await renovarPacote(conn, r.insertId);
    return { id: r.insertId, criados: ren.criados };
  });
  res.status(201).json({ pacote: await buscar(resultado.id), sessoes_criadas: resultado.criados });
}));

// Editar: atualiza cadastro, preço do mês em aberto e SOMENTE as sessões futuras ainda "agendado".
// A data de início não muda (ela define a âncora dos ciclos e da alternância quinzenal).
router.put('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const d = lerCorpo(req.body, false);
  const r = await withTransaction(async (conn) => {
    const atual = await one(conn, 'SELECT * FROM pacotes WHERE id = ? AND excluido = 0 FOR UPDATE', [id]);
    if (!atual) throw new HttpError(404, 'Pacote não encontrado.');
    await conn.query('UPDATE clientes SET nome = ?, endereco = ? WHERE id = ?', [d.cliente_nome, d.endereco, atual.cliente_id]);
    await conn.query('UPDATE pets SET nome = ?, raca = ? WHERE id = ?', [d.pet_nome, d.raca, atual.pet_id]);
    const legado = !atual.frequencia;
    const venc = legado ? cicloIntervalo(atual.data_contratacao, 0).fim : atual.data_vencimento;
    await conn.query(
      'UPDATE pacotes SET nome = ?, servicos = ?, frequencia = ?, dia_semana = ?, valor = ?, data_vencimento = ? WHERE id = ?',
      [d.nome, d.servicos, d.frequencia, d.dia_semana, d.valor, venc, id]);
    // O novo preço vale para o mês em aberto; meses já pagos mantêm o valor cobrado.
    await conn.query(
      `UPDATE pacote_ciclos SET valor_base = ? WHERE pacote_id = ? AND pago = 0
         AND numero = (SELECT m FROM (SELECT MAX(numero) AS m FROM pacote_ciclos WHERE pacote_id = ?) x)`,
      [d.valor, id, id]);
    if (legado) return renovarPacote(conn, id); // converte o pacote antigo ao novo modelo
    return sincronizarSessoes(conn, id, { desde: todayStr() });
  });
  res.json({ pacote: await buscar(id), criados: r.criados || 0, removidos: r.removidos || 0 });
}));

// Pagamento do mês atual (ou de um ciclo específico via ciclo_id). Atômico: nunca registra duas vezes.
router.patch('/:id/pagar', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  const p = await buscar(id);
  const data = dateOrNull(req.body.data_pagamento, 'Data de pagamento') || todayStr();
  if (p.legado) {
    const [r] = await pool.query('UPDATE pacotes SET pago = 1, data_pagamento = ? WHERE id = ? AND pago = 0', [data, id]);
    if (!r.affectedRows) throw new HttpError(409, 'Este pacote já está marcado como pago.');
  } else {
    const cicloId = intOrNull(req.body.ciclo_id) || (p.ciclo_atual && p.ciclo_atual.id);
    await withTransaction((conn) => pagarCiclo(conn, id, cicloId, data));
  }
  res.json(await buscar(id));
}));

router.patch('/:id/ciclos/:cicloId/pagar', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  await buscar(id);
  await withTransaction((conn) => pagarCiclo(conn, id, intOrNull(req.params.cicloId), dateOrNull(req.body.data_pagamento, 'Data de pagamento')));
  res.json(await buscar(id));
}));

// Encerrar: para a renovação automática e remove só as sessões futuras ainda "agendado". Histórico permanece.
router.patch('/:id/encerrar', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  await withTransaction(async (conn) => {
    const atual = await one(conn, 'SELECT id, encerrado FROM pacotes WHERE id = ? AND excluido = 0 FOR UPDATE', [id]);
    if (!atual) throw new HttpError(404, 'Pacote não encontrado.');
    if (atual.encerrado) throw new HttpError(409, 'Este pacote já está encerrado.');
    await conn.query('UPDATE pacotes SET encerrado = 1 WHERE id = ?', [id]);
    await sincronizarSessoes(conn, id, { desde: null });
  });
  res.json(await buscar(id));
}));

// Excluir = ocultar o pacote e remover só as sessões futuras ainda "agendado".
router.delete('/:id', ah(async (req, res) => {
  const id = intOrNull(req.params.id);
  await withTransaction(async (conn) => {
    const atual = await one(conn, 'SELECT id FROM pacotes WHERE id = ? AND excluido = 0 FOR UPDATE', [id]);
    if (!atual) throw new HttpError(404, 'Pacote não encontrado.');
    await conn.query('UPDATE pacotes SET excluido = 1 WHERE id = ?', [id]);
    await sincronizarSessoes(conn, id, { desde: null });
  });
  res.json({ ok: true });
}));

module.exports = router;
