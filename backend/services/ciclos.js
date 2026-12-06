// Ciclos mensais dos pacotes: renovação automática, banho extra e pagamento por ciclo.
//  - Ciclo k vai de (início + k meses) até (início + k+1 meses − 1 dia).
//  - O preço cobre 4 banhos/mês (semanal) ou 2 (quinzenal). Se o ciclo tiver mais, cobra-se
//    o banho a mais = preço ÷ 4 (semanal) ou ÷ 2 (quinzenal) por banho excedente.
//  - O botão "Pago" é por ciclo: ao renovar nasce um ciclo novo "não pago"; os anteriores
//    ficam guardados (histórico e valores atrasados).
const { pool, one, withTransaction } = require('../db');
const { HttpError, todayStr, addDays, dateOrNull } = require('../util');
const { sincronizarSessoes } = require('./recorrencia');

const p2 = (n) => String(n).padStart(2, '0');
const round2 = (n) => Math.round(n * 100) / 100;
const BASE_BANHOS = { semanal: 4, quinzenal: 2 };

// Soma n meses mantendo o dia do início (ajusta para o último dia do mês se preciso).
function addMeses(inicio, n) {
  const [y, m, d] = inicio.split('-').map(Number);
  const total = m - 1 + n;
  const ano = y + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return `${ano}-${p2(mes + 1)}-${p2(Math.min(d, ultimo))}`;
}

function cicloIntervalo(inicio, k) {
  return { inicio: addMeses(inicio, k), fim: addDays(addMeses(inicio, k + 1), -1) };
}

// Índice do ciclo que contém a data (−1 se a data é anterior ao início do pacote).
function indiceCiclo(inicio, data) {
  if (data < inicio) return -1;
  const [y1, m1] = inicio.split('-').map(Number);
  const [y2, m2] = data.split('-').map(Number);
  let k = (y2 - y1) * 12 + (m2 - m1);
  while (k > 0 && addMeses(inicio, k) > data) k--;
  while (addMeses(inicio, k + 1) <= data) k++;
  return k;
}

function calcularCobranca({ frequencia, valorBase, banhos }) {
  const base = BASE_BANHOS[frequencia] || 4;
  const extraQtd = Math.max(0, banhos - base);
  const valorExtra = round2(round2(valorBase / base) * extraQtd);
  return { base, extra_qtd: extraQtd, valor_extra: valorExtra, valor_total: round2(valorBase + valorExtra) };
}

// Ciclos de vários pacotes, já com contagem de banhos (sessões não canceladas) e valores.
async function carregarCiclos(conn, pacoteIds) {
  const mapa = new Map();
  if (!pacoteIds.length) return mapa;
  const [rows] = await conn.query(
    `SELECT c.*, pk.frequencia,
       (SELECT COUNT(*) FROM agendamentos a WHERE a.pacote_id = c.pacote_id
          AND a.data_agendamento BETWEEN c.inicio AND c.fim AND a.status NOT IN ('cancelado','desmarcado')) AS banhos
     FROM pacote_ciclos c JOIN pacotes pk ON pk.id = c.pacote_id
     WHERE c.pacote_id IN (?) ORDER BY c.pacote_id, c.numero`, [pacoteIds]);
  rows.forEach((r) => {
    const cob = calcularCobranca({ frequencia: r.frequencia, valorBase: Number(r.valor_base), banhos: Number(r.banhos) });
    const lista = mapa.get(r.pacote_id) || [];
    lista.push({
      id: r.id, numero: r.numero, inicio: r.inicio, fim: r.fim, valor_base: Number(r.valor_base), banhos: Number(r.banhos), ...cob,
      pago: !!r.pago, data_pagamento: r.data_pagamento, valor_pago: r.valor_pago === null ? null : Number(r.valor_pago),
      valor_a_cobrar: r.pago ? Number(r.valor_pago) : cob.valor_total,
    });
    mapa.set(r.pacote_id, lista);
  });
  return mapa;
}

// Resumo do ciclo atual (último) e dos ciclos anteriores ainda não pagos (atrasados).
function resumirCiclos(ciclos) {
  const atual = ciclos.length ? ciclos[ciclos.length - 1] : null;
  const atrasados = ciclos.filter((c) => !c.pago && atual && c.numero < atual.numero);
  return {
    ciclo_atual: atual,
    atrasados: { qtd: atrasados.length, valor: round2(atrasados.reduce((s, c) => s + c.valor_a_cobrar, 0)) },
  };
}

// Renova um pacote: cria os ciclos que faltam até o ciclo da data de hoje e gera as sessões de cada um.
// Só gera sessões quando nasce um ciclo novo (não recria datas antigas em reexecuções).
async function renovarPacote(conn, pacoteId) {
  const pk = await one(conn, 'SELECT * FROM pacotes WHERE id = ? FOR UPDATE', [pacoteId]);
  if (!pk || pk.excluido || pk.encerrado || !pk.frequencia) return { ciclos: 0, criados: 0 };
  const hoje = todayStr();
  const kAtual = Math.max(0, indiceCiclo(pk.data_contratacao, hoje));
  const ult = await one(conn, 'SELECT MAX(numero) AS n FROM pacote_ciclos WHERE pacote_id = ?', [pacoteId]);
  let k = ult && ult.n !== null ? ult.n + 1 : 0;
  let ciclos = 0;
  let criados = 0;
  for (; k <= kAtual; k++) {
    const { inicio, fim } = cicloIntervalo(pk.data_contratacao, k);
    // Pacotes da versão anterior: o primeiro ciclo herda o pagamento que já estava marcado.
    const herda = k === 0 && pk.pago;
    await conn.query(
      `INSERT IGNORE INTO pacote_ciclos (pacote_id, numero, inicio, fim, valor_base, pago, data_pagamento, valor_pago)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [pacoteId, k, inicio, fim, pk.valor, herda ? 1 : 0, herda ? pk.data_pagamento : null, herda ? pk.valor : null]);
    await conn.query('UPDATE pacotes SET data_vencimento = ?, data_ultima_renovacao = ? WHERE id = ?', [fim, k > 0 ? inicio : null, pacoteId]);
    const r = await sincronizarSessoes(conn, pacoteId, { desde: inicio });
    ciclos++;
    criados += r.criados;
  }
  return { ciclos, criados };
}

async function renovarTodos() {
  const [rows] = await pool.query('SELECT id FROM pacotes WHERE excluido = 0 AND encerrado = 0 AND frequencia IS NOT NULL');
  let ciclos = 0;
  for (const r of rows) ciclos += (await withTransaction((conn) => renovarPacote(conn, r.id))).ciclos;
  return ciclos;
}

// Chamado em rotas de leitura (agenda, pacotes, início): garante a renovação em dia, no máximo 1x por minuto.
let ultima = 0;
async function garantirRenovacao() {
  if (Date.now() - ultima < 60000) return;
  ultima = Date.now();
  try { await renovarTodos(); } catch (e) { ultima = 0; console.error('Renovação de pacotes:', e.message); }
}

// Marca um ciclo como pago (operação atômica: nunca registra o mesmo pagamento duas vezes).
async function pagarCiclo(conn, pacoteId, cicloId, dataPagamento) {
  const data = dateOrNull(dataPagamento, 'Data de pagamento') || todayStr();
  const mapa = await carregarCiclos(conn, [pacoteId]);
  const ciclo = (mapa.get(pacoteId) || []).find((c) => c.id === cicloId);
  if (!ciclo) throw new HttpError(404, 'Ciclo não encontrado.');
  if (ciclo.pago) throw new HttpError(409, 'Este mês do pacote já está marcado como pago.');
  const [r] = await conn.query(
    'UPDATE pacote_ciclos SET pago = 1, data_pagamento = ?, valor_pago = ? WHERE id = ? AND pacote_id = ? AND pago = 0',
    [data, ciclo.valor_total, cicloId, pacoteId]);
  if (!r.affectedRows) throw new HttpError(409, 'Este mês do pacote já está marcado como pago.');
  return ciclo.valor_total;
}

// Lembretes de cobrança: pacotes ativos cujo ciclo atual tem banho extra e ainda não foi pago.
async function lembretesExtra() {
  const [pacotes] = await pool.query(
    `SELECT pk.id, c.nome AS cliente_nome, pt.nome AS pet_nome FROM pacotes pk
     JOIN clientes c ON c.id = pk.cliente_id JOIN pets pt ON pt.id = pk.pet_id
     WHERE pk.excluido = 0 AND pk.encerrado = 0 AND pk.frequencia IS NOT NULL`);
  const mapa = await carregarCiclos(pool, pacotes.map((p) => p.id));
  const itens = [];
  pacotes.forEach((p) => {
    const lista = mapa.get(p.id) || [];
    const c = lista.length ? lista[lista.length - 1] : null;
    if (c && !c.pago && c.extra_qtd > 0) {
      itens.push({ pacote_id: p.id, cliente_nome: p.cliente_nome, pet_nome: p.pet_nome, ciclo_inicio: c.inicio, ciclo_fim: c.fim,
        banhos: c.banhos, valor_extra: c.valor_extra, valor_total: c.valor_total });
    }
  });
  return itens;
}

module.exports = {
  addMeses, cicloIntervalo, indiceCiclo, calcularCobranca, carregarCiclos, resumirCiclos,
  renovarPacote, renovarTodos, garantirRenovacao, pagarCiclo, lembretesExtra, round2,
};
