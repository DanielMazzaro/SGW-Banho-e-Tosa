// Geração de datas e de sessões (agendamentos) dos pacotes recorrentes.
const { one } = require('../db');
const { HttpError, todayStr } = require('../util');

const DIA_MS = 86400000;
const MAX_DATAS = 800;

const toMs = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const toStr = (ms) => new Date(ms).toISOString().slice(0, 10);

// Datas de ocorrência. diaSemana: 0 = domingo ... 6 = sábado.
//  - semanal:   todo diaSemana, de 7 em 7 dias;
//  - quinzenal: mesmo diaSemana, de 14 em 14 dias (uma semana sim, outra não).
// A sequência é ANCORADA na primeira ocorrência do dia da semana em/depois de "inicio";
// por isso a alternância (semana sim/não) se mantém ao longo de todos os ciclos mensais.
// "de" (opcional) só limita o início da lista, sem alterar a âncora.
function datasRecorrencia({ frequencia, diaSemana, inicio, fim, de = null }) {
  if (!['semanal', 'quinzenal'].includes(frequencia)) throw new HttpError(400, 'Frequência inválida.');
  if (!Number.isInteger(diaSemana) || diaSemana < 0 || diaSemana > 6) throw new HttpError(400, 'Dia da semana inválido.');
  const ini = toMs(inicio);
  const fimMs = toMs(fim);
  if (fimMs < ini) throw new HttpError(400, 'O fim do período não pode ser anterior à data de início.');
  const passo = (frequencia === 'quinzenal' ? 14 : 7) * DIA_MS;
  let dt = ini + ((diaSemana - new Date(ini).getUTCDay() + 7) % 7) * DIA_MS;
  if (de) {
    const deMs = toMs(de);
    if (deMs > dt) dt += Math.ceil((deMs - dt) / passo) * passo;
  }
  const datas = [];
  for (; dt <= fimMs; dt += passo) {
    datas.push(toStr(dt));
    if (datas.length > MAX_DATAS) throw new HttpError(400, 'Período muito longo para gerar agendamentos.');
  }
  return datas;
}

// Cria/ajusta as sessões de um pacote SEM duplicar (UNIQUE pacote_id + data).
// As sessões vão da âncora até "data_vencimento" do pacote (= fim do ciclo atual).
//  - desde: só cria datas a partir dela (criação/renovação: início do ciclo; edição: hoje);
//  - sessões futuras ainda "agendado" que deixaram de fazer sentido são removidas;
//  - sessões canceladas/concluídas/em andamento e o passado nunca são apagados nem recriados.
// Pacote excluído ou encerrado não mantém sessões futuras "agendado".
async function sincronizarSessoes(conn, pacoteId, { desde = null } = {}) {
  const pk = await one(conn,
    `SELECT pk.*, c.nome AS cliente_nome, p.nome AS pet_nome, p.raca AS pet_raca
     FROM pacotes pk JOIN clientes c ON c.id = pk.cliente_id JOIN pets p ON p.id = pk.pet_id
     WHERE pk.id = ? FOR UPDATE`, [pacoteId]);
  if (!pk) throw new HttpError(404, 'Pacote não encontrado.');
  if (!pk.frequencia || !pk.data_vencimento) return { criados: 0, removidos: 0 };

  const hoje = todayStr();
  const inativo = pk.excluido || pk.encerrado;
  const de = desde ? (desde < hoje ? desde : hoje) : null;
  const desejadas = inativo
    ? []
    : datasRecorrencia({ frequencia: pk.frequencia, diaSemana: pk.dia_semana, inicio: pk.data_contratacao, fim: pk.data_vencimento, de });
  const desejSet = new Set(desejadas);

  const [existentes] = await conn.query(
    'SELECT id, data_agendamento, status FROM agendamentos WHERE pacote_id = ?', [pacoteId]);
  const existSet = new Set(existentes.map((e) => e.data_agendamento));

  const remover = existentes.filter((e) => e.status === 'agendado' && e.data_agendamento >= hoje && !desejSet.has(e.data_agendamento));
  if (remover.length) await conn.query('DELETE FROM agendamentos WHERE id IN (?)', [remover.map((e) => e.id)]);

  if (!inativo) {
    await conn.query(
      `UPDATE agendamentos SET pet_id = ?, cliente_id = ?, cliente_nome = ?, pet_nome = ?, raca = ?, servicos = ?, servico = ?
       WHERE pacote_id = ? AND status = 'agendado' AND data_agendamento >= ?`,
      [pk.pet_id, pk.cliente_id, pk.cliente_nome, pk.pet_nome, pk.pet_raca, pk.servicos, pk.servicos, pacoteId, hoje]);
  }

  const piso = desde || '0000-00-00';
  const novas = desejadas.filter((d) => d >= piso && !existSet.has(d));
  for (let i = 0; i < novas.length; i += 100) {
    const lote = novas.slice(i, i + 100);
    await conn.query(
      `INSERT INTO agendamentos (pet_id, cliente_id, pacote_id, tipo, data_agendamento, cliente_nome, pet_nome, raca, servicos, servico, status)
       VALUES ? ON DUPLICATE KEY UPDATE id = id`,
      [lote.map((d) => [pk.pet_id, pk.cliente_id, pacoteId, 'pacote', d, pk.cliente_nome, pk.pet_nome, pk.pet_raca, pk.servicos, pk.servicos, 'agendado'])]);
  }

  const total = (await one(conn, 'SELECT COUNT(*) AS n FROM agendamentos WHERE pacote_id = ?', [pacoteId])).n;
  await conn.query('UPDATE pacotes SET quantidade_total = ? WHERE id = ?', [Math.max(total, 1), pacoteId]);
  return { criados: novas.length, removidos: remover.length };
}

module.exports = { datasRecorrencia, sincronizarSessoes };
