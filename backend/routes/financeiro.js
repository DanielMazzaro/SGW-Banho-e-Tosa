// Financeiro: receita dos atendimentos COMUNS (concluídos e já passados) e receita de PACOTES (pagamentos), separadas.
// O "total geral estimado" soma comuns + pacotes já recebidos (não inclui o que ainda falta receber).
const express = require('express');
const { pool } = require('../db');
const { ah, todayStr, addDays } = require('../util');
const { fecharPeriodos, somaComuns, segunda, ultimoDiaDoMes, pendenciasComuns, RECEITA } = require('../services/fechamentos');
const { renovarTodos } = require('../services/ciclos');
const { resumoPacotes, pagamentosDoAno } = require('../services/receitaPacotes');

const router = express.Router();
const num = (r) => ({ ...r, total: Number(r.total), quantidade: Number(r.quantidade) });
const r2 = (n) => Math.round(n * 100) / 100;

router.get('/resumo', ah(async (req, res) => {
  await renovarTodos();
  await fecharPeriodos(); // coloca em dia os fechamentos pendentes (idempotente)
  const hoje = todayStr();
  const semIni = segunda(hoje);
  const semFim = addDays(semIni, 6);
  const mesRef = hoje.slice(0, 7);
  const mesIni = `${mesRef}-01`;
  const mesFim = ultimoDiaDoMes(mesIni);
  const [semana, mes, pacotes, pendencias] = await Promise.all([
    somaComuns(semIni, semFim), somaComuns(mesIni, mesFim), resumoPacotes(hoje), pendenciasComuns(),
  ]);
  const [semanasFechadasDoMes] = await pool.query(
    'SELECT * FROM fechamentos_semanais WHERE mes_ref = ? ORDER BY periodo_inicio', [mesRef]);
  const [anos] = await pool.query(
    `SELECT ano FROM (
       SELECT LEFT(mes_ref, 4) AS ano FROM fechamentos_semanais
       UNION SELECT LEFT(data_pagamento, 4) FROM pacote_ciclos WHERE pago = 1
       UNION SELECT LEFT(data_pagamento, 4) FROM pacotes WHERE pago = 1 AND data_pagamento IS NOT NULL
       UNION SELECT LEFT(data_agendamento, 4) FROM agendamentos WHERE tipo = 'comum' AND status = 'concluido'
     ) x WHERE ano IS NOT NULL ORDER BY ano DESC`);
  const anosLista = anos.map((a) => a.ano);
  if (!anosLista.includes(hoje.slice(0, 4))) anosLista.unshift(hoje.slice(0, 4));
  res.json({
    hoje,
    semana_atual: { inicio: semIni, fim: semFim, ...semana },
    mes_atual: { mes_ref: mesRef, inicio: mesIni, fim: mesFim, ...mes, semanas_fechadas: semanasFechadasDoMes.map(num) },
    pacotes,
    estimado_mes: r2(mes.total + pacotes.recebido_mes),
    pendencias,
    anos: anosLista,
  });
}));

router.get('/historico', ah(async (req, res) => {
  await fecharPeriodos();
  const hoje = todayStr();
  const ano = /^\d{4}$/.test(req.query.ano || '') ? req.query.ano : hoje.slice(0, 4);
  const filtro = `${ano}-%`;
  const [semanas] = await pool.query('SELECT * FROM fechamentos_semanais WHERE mes_ref LIKE ? ORDER BY periodo_inicio', [filtro]);
  const [mesesFechados] = await pool.query('SELECT mes_ref FROM fechamentos_mensais WHERE mes_ref LIKE ?', [filtro]);
  const [abertos] = await pool.query(
    `SELECT LEFT(data_agendamento, 7) AS mes_ref, COALESCE(SUM(preco), 0) AS total, COUNT(*) AS quantidade FROM agendamentos
     WHERE ${RECEITA} AND fechamento_id IS NULL AND data_agendamento LIKE ? GROUP BY LEFT(data_agendamento, 7)`, [hoje, filtro]);
  const pagamentos = await pagamentosDoAno(ano);

  const meses = new Set([...semanas.map((s) => s.mes_ref), ...abertos.map((a) => a.mes_ref), ...pagamentos.map((p) => p.data_pagamento.slice(0, 7))]);
  const fechados = new Set(mesesFechados.map((m) => m.mes_ref));
  const lista = [...meses].sort().reverse().map((mes_ref) => {
    const sem = semanas.filter((s) => s.mes_ref === mes_ref).map(num);
    const ab = abertos.find((a) => a.mes_ref === mes_ref);
    const pags = pagamentos.filter((p) => p.data_pagamento.slice(0, 7) === mes_ref);
    const comuns = {
      total: r2(sem.reduce((t, s) => t + s.total, 0) + (ab ? Number(ab.total) : 0)),
      quantidade: sem.reduce((t, s) => t + s.quantidade, 0) + (ab ? Number(ab.quantidade) : 0),
      fechado: fechados.has(mes_ref), semanas: sem, aberto: ab ? { total: Number(ab.total), quantidade: Number(ab.quantidade) } : null,
    };
    const recebido = r2(pags.reduce((t, p) => t + p.valor, 0));
    return {
      mes_ref, atual: mes_ref === hoje.slice(0, 7), comuns,
      pacotes: { recebido, quantidade: pags.length, itens: pags },
      total_estimado: r2(comuns.total + recebido),
    };
  });
  res.json({ ano, meses: lista });
}));

module.exports = router;
