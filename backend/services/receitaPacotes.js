// Receita de pacotes (calculada ao vivo; separada da receita dos atendimentos comuns).
//  - Recebido: ciclos pagos, no mês da DATA DO PAGAMENTO (+ pacotes antigos já pagos).
//  - A receber: ciclos ainda não pagos de pacotes não excluídos (mês atual + meses anteriores em atraso).
const { pool } = require('../db');
const { carregarCiclos, round2 } = require('./ciclos');

async function resumoPacotes(hoje) {
  const mesRef = hoje.slice(0, 7);
  const [pagos] = await pool.query(
    `SELECT data_pagamento, valor_pago AS valor FROM pacote_ciclos WHERE pago = 1
     UNION ALL
     SELECT data_pagamento, valor FROM pacotes WHERE frequencia IS NULL AND pago = 1`);
  let recebidoTotal = 0; let recebidoMes = 0; let qtdMes = 0;
  pagos.forEach((p) => {
    recebidoTotal += Number(p.valor || 0);
    if (p.data_pagamento && p.data_pagamento.slice(0, 7) === mesRef) { recebidoMes += Number(p.valor || 0); qtdMes++; }
  });

  const [ativos] = await pool.query('SELECT id, frequencia, pago, valor FROM pacotes WHERE excluido = 0');
  const mapa = await carregarCiclos(pool, ativos.filter((p) => p.frequencia).map((p) => p.id));
  let aReceber = 0; let atrasado = 0; let qtdReceber = 0; let qtdAtrasado = 0;
  ativos.forEach((p) => {
    if (!p.frequencia) { if (!p.pago) { aReceber += Number(p.valor); qtdReceber++; } return; }
    (mapa.get(p.id) || []).forEach((c) => {
      if (c.pago) return;
      aReceber += c.valor_total; qtdReceber++;
      if (c.fim < hoje) { atrasado += c.valor_total; qtdAtrasado++; }
    });
  });
  return {
    recebido_total: round2(recebidoTotal), recebido_mes: round2(recebidoMes), recebido_mes_qtd: qtdMes,
    a_receber_total: round2(aReceber), a_receber_qtd: qtdReceber,
    atrasado_total: round2(atrasado), atrasado_qtd: qtdAtrasado,
  };
}

// Pagamentos de um ano (com cliente e pet), para o histórico mensal.
async function pagamentosDoAno(ano) {
  const [rows] = await pool.query(
    `SELECT t.data_pagamento, t.valor, t.ciclo_inicio, t.ciclo_fim, t.pacote_id, c.nome AS cliente_nome, pt.nome AS pet_nome FROM (
       SELECT ci.pacote_id, ci.data_pagamento, ci.valor_pago AS valor, ci.inicio AS ciclo_inicio, ci.fim AS ciclo_fim
         FROM pacote_ciclos ci WHERE ci.pago = 1
       UNION ALL
       SELECT id, data_pagamento, valor, NULL, NULL FROM pacotes WHERE frequencia IS NULL AND pago = 1
     ) t JOIN pacotes pk ON pk.id = t.pacote_id
       JOIN clientes c ON c.id = pk.cliente_id JOIN pets pt ON pt.id = pk.pet_id
     WHERE t.data_pagamento LIKE ? ORDER BY t.data_pagamento DESC`, [`${ano}-%`]);
  return rows.map((r) => ({ ...r, valor: Number(r.valor) }));
}

module.exports = { resumoPacotes, pagamentosDoAno };
