// Fechamentos financeiros automáticos (somente atendimentos COMUNS).
// REGRA DE RECEITA: um atendimento comum só vira receita quando está CONCLUÍDO e a data
// agendada JÁ PASSOU (data < hoje). Futuros e do dia de hoje nunca entram. Cada atendimento
// é contado uma única vez: ao fechar uma semana ele recebe agendamentos.fechamento_id.
// - Semana = segunda a domingo. Uma semana que atravessa dois meses vira dois segmentos,
//   cada um pertencendo ao mês da data em que os atendimentos aconteceram.
// - Um segmento só fecha depois de terminar (primeira execução após o último dia dele),
//   e fica FIXO: INSERT IGNORE + UNIQUE impedem duplicidade e nada é recalculado depois.
// - O mês fecha quando todos os seus segmentos fecharam; total = soma dos segmentos.
const { pool, one, withTransaction } = require('../db');
const { todayStr } = require('../util');

const DIA_MS = 86400000;
const toMs = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const toStr = (ms) => new Date(ms).toISOString().slice(0, 10);
const segunda = (s) => { const ms = toMs(s); return toStr(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DIA_MS); };
const ultimoDiaDoMes = (s) => { const [y, m] = s.split('-').map(Number); return toStr(Date.UTC(y, m, 0)); };

// Segmentos (semana ∩ mês) entre duas datas, cobrindo semanas inteiras.
function segmentos(deData, ateData) {
  const out = [];
  for (let ini = segunda(deData); ini <= ateData; ini = toStr(toMs(ini) + 7 * DIA_MS)) {
    const dom = toStr(toMs(ini) + 6 * DIA_MS);
    let ps = ini;
    while (ps <= dom) {
      const fimMes = ultimoDiaDoMes(ps);
      const pe = fimMes < dom ? fimMes : dom;
      out.push({ semana_inicio: ini, periodo_inicio: ps, periodo_fim: pe, mes_ref: ps.slice(0, 7) });
      ps = toStr(toMs(pe) + DIA_MS);
    }
  }
  return out;
}

// Condição SQL da receita (hoje é passado como parâmetro).
const RECEITA = "tipo = 'comum' AND status = 'concluido' AND data_agendamento < ?";

// Soma de receita entre duas datas (períodos formados por segmentos inteiros):
// atendimentos ainda não fechados (ao vivo) + fechamentos semanais já gravados dentro do intervalo.
async function somaComuns(de, ate, conn = pool) {
  const hoje = todayStr();
  const vivo = await one(conn,
    `SELECT COALESCE(SUM(preco), 0) AS total, COUNT(*) AS qtd FROM agendamentos
     WHERE ${RECEITA} AND fechamento_id IS NULL AND data_agendamento BETWEEN ? AND ?`, [hoje, de, ate]);
  const fechado = await one(conn,
    `SELECT COALESCE(SUM(total), 0) AS total, COALESCE(SUM(quantidade), 0) AS qtd FROM fechamentos_semanais
     WHERE periodo_inicio >= ? AND periodo_fim <= ?`, [de, ate]);
  return { total: Number(vivo.total) + Number(fechado.total), quantidade: Number(vivo.qtd) + Number(fechado.qtd) };
}

// Atendimentos comuns de dias anteriores que ainda não foram concluídos nem cancelados.
// Enquanto existirem, a semana não fecha (o valor poderia entrar depois de fechada).
async function pendenciasComuns(conn = pool) {
  const [rows] = await conn.query(
    `SELECT data_agendamento AS data, COUNT(*) AS quantidade FROM agendamentos
     WHERE tipo = 'comum' AND status IN ('agendado','em_andamento') AND data_agendamento < ?
     GROUP BY data_agendamento ORDER BY data_agendamento`, [todayStr()]);
  return rows.map((r) => ({ data: r.data, quantidade: Number(r.quantidade) }));
}

// True se a data já pertence a um período financeiro fechado (não aceita mais receita nova).
async function dataEmPeriodoFechado(data, conn = pool) {
  const s = await one(conn, 'SELECT id FROM fechamentos_semanais WHERE ? BETWEEN periodo_inicio AND periodo_fim LIMIT 1', [data]);
  if (s) return true;
  return !!(await one(conn, 'SELECT id FROM fechamentos_mensais WHERE mes_ref = ? LIMIT 1', [data.slice(0, 7)]));
}

async function fecharPeriodos() {
  const hoje = todayStr();
  const primeiro = await one(pool,
    `SELECT MIN(data_agendamento) AS d FROM agendamentos WHERE ${RECEITA} AND fechamento_id IS NULL`, [hoje]);
  const [mesesFechados] = await pool.query('SELECT mes_ref FROM fechamentos_mensais');
  const jaFechado = new Set(mesesFechados.map((m) => m.mes_ref));
  let semanas = 0;
  let meses = 0;

  // 1) segmentos (semana ∩ mês) já encerrados, sem pendências e com atendimentos concluídos
  if (primeiro && primeiro.d) {
    const encerrados = segmentos(primeiro.d, hoje).filter((s) => s.periodo_fim < hoje && !jaFechado.has(s.mes_ref));
    for (const s of encerrados) {
      semanas += await withTransaction(async (conn) => {
        if (await one(conn, 'SELECT id FROM fechamentos_semanais WHERE periodo_inicio = ?', [s.periodo_inicio])) return 0;
        const pend = await one(conn,
          `SELECT COUNT(*) AS n FROM agendamentos WHERE tipo = 'comum' AND status IN ('agendado','em_andamento')
           AND data_agendamento BETWEEN ? AND ?`, [s.periodo_inicio, s.periodo_fim]);
        if (pend.n) return 0;
        const [linhas] = await conn.query(
          `SELECT id, preco FROM agendamentos WHERE ${RECEITA} AND fechamento_id IS NULL
           AND data_agendamento BETWEEN ? AND ? FOR UPDATE`, [hoje, s.periodo_inicio, s.periodo_fim]);
        if (!linhas.length) return 0; // sem atendimentos: nada a registrar
        const total = linhas.reduce((t, l) => t + Number(l.preco || 0), 0);
        const [r] = await conn.query(
          `INSERT IGNORE INTO fechamentos_semanais (semana_inicio, periodo_inicio, periodo_fim, mes_ref, total, quantidade)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [s.semana_inicio, s.periodo_inicio, s.periodo_fim, s.mes_ref, Math.round(total * 100) / 100, linhas.length]);
        if (!r.affectedRows) return 0;
        await conn.query('UPDATE agendamentos SET fechamento_id = ? WHERE id IN (?)', [r.insertId, linhas.map((l) => l.id)]);
        return 1;
      });
    }
  }

  // 2) meses encerrados, sem pendências e sem receita solta: total = soma dos segmentos fechados
  const [candidatos] = await pool.query(
    'SELECT mes_ref, SUM(total) AS total, SUM(quantidade) AS qtd FROM fechamentos_semanais GROUP BY mes_ref');
  for (const m of candidatos) {
    const ini = `${m.mes_ref}-01`;
    const fim = ultimoDiaDoMes(ini);
    if (jaFechado.has(m.mes_ref) || fim >= hoje) continue;
    const aberto = await one(pool,
      `SELECT COUNT(*) AS n FROM agendamentos WHERE data_agendamento BETWEEN ? AND ? AND tipo = 'comum'
       AND ((status IN ('agendado','em_andamento')) OR (${RECEITA} AND fechamento_id IS NULL))`, [ini, fim, hoje]);
    if (aberto.n) continue;
    const [r] = await pool.query(
      'INSERT IGNORE INTO fechamentos_mensais (mes_ref, total, quantidade) VALUES (?, ?, ?)',
      [m.mes_ref, Number(m.total), Number(m.qtd)]);
    meses += r.affectedRows;
  }
  return { semanas, meses };
}

module.exports = { fecharPeriodos, segmentos, somaComuns, segunda, ultimoDiaDoMes, pendenciasComuns, dataEmPeriodoFechado, RECEITA };
