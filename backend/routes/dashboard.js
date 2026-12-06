const express = require('express');
const { pool, one } = require('../db');
const { ah, todayStr, addDays } = require('../util');
const { listarAgendamentos, listarPetsDoDia } = require('../services/agendamentos');
const { somaComuns, segunda } = require('../services/fechamentos');
const { garantirRenovacao, lembretesExtra } = require('../services/ciclos');
const { resumoPacotes } = require('../services/receitaPacotes');

const router = express.Router();

router.get('/', ah(async (req, res) => {
  await garantirRenovacao();
  const hoje = todayStr();
  const semIni = segunda(hoje);
  const [agendados, concluidos, clientes, pacotes, semana, proximos, petsDoDia, lembretes] = await Promise.all([
    one(pool, "SELECT COUNT(*) AS n FROM agendamentos WHERE data_agendamento = ? AND status NOT IN ('cancelado','desmarcado')", [hoje]),
    one(pool, "SELECT COUNT(*) AS n FROM agendamentos WHERE status = 'concluido' AND data_agendamento = ?", [hoje]),
    one(pool, 'SELECT COUNT(DISTINCT cliente_id) AS n FROM pacotes WHERE excluido = 0 AND encerrado = 0'),
    resumoPacotes(hoje),
    somaComuns(semIni, addDays(semIni, 6)),
    listarAgendamentos("WHERE a.status = 'agendado' AND a.data_agendamento > ?", [hoje], undefined, 8),
    listarPetsDoDia(hoje),
    lembretesExtra(),
  ]);
  res.json({
    hoje,
    cards: {
      pets_agendados_hoje: agendados.n,
      atendimentos_concluidos_hoje: concluidos.n,
      clientes_com_pacote: clientes.n,
      receita_comum_semana: semana.total,
      pacotes_pendentes_qtd: pacotes.a_receber_qtd,
      pacotes_pendentes_valor: pacotes.a_receber_total,
    },
    lembretes_extra: lembretes,
    proximos,
    pets_do_dia: petsDoDia,
  });
}));

module.exports = router;
