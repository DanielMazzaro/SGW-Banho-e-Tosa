import { api } from '../api.js';
import { esc, icon, fmtMoney, fmtDate, fmtTime, erro, vazio, tipoBadge } from '../ui.js';
import { listaAgendamentos, resumoStatus, ligarAcoesStatus } from '../petsDoDia.js';

let timer = null;
let dados = null;

function card(href, ic, tom, valor, rotulo) {
  return `<a class="stat" href="${href}"><span class="stat-icon ${tom}">${icon(ic, 22)}</span>
    <span><div class="stat-value">${valor}</div><div class="stat-label">${rotulo}</div></span></a>`;
}

function desenhar(root) {
  const c = dados.cards;
  root.querySelector('#dash-cards').innerHTML = [
    card('#/agenda', 'calendar', 'info', c.pets_agendados_hoje, 'Pets agendados hoje'),
    card('#/atendimentos', 'check', 'ok', c.atendimentos_concluidos_hoje, 'Concluídos hoje'),
    card('#/pacotes', 'users', '', c.clientes_com_pacote, 'Clientes com pacote'),
    card('#/financeiro', 'dollar', 'ok', fmtMoney(c.receita_comum_semana), 'Receita comum da semana'),
    card('#/pacotes', 'clock', 'warn', fmtMoney(c.pacotes_pendentes_valor), `Pacotes a receber (${c.pacotes_pendentes_qtd})`),
  ].join('');

  const lem = dados.lembretes_extra || [];
  root.querySelector('#dash-lembretes').innerHTML = lem.length
    ? `<section class="panel"><div class="panel-head"><h2>Lembretes de cobrança</h2><a href="#/pacotes">Ver pacotes</a></div>
        <div class="alert"><strong>Banho extra a cobrar neste mês:</strong><ul>${lem.map((l) => `<li>${esc(l.pet_nome)} (${esc(l.cliente_nome)}): ${l.banhos} banhos de ${fmtDate(l.ciclo_inicio)} a ${fmtDate(l.ciclo_fim)} —
          total a cobrar <strong>${fmtMoney(l.valor_total)}</strong> (inclui ${fmtMoney(l.valor_extra)} de banho extra)</li>`).join('')}</ul></div></section>`
    : '';

  root.querySelector('#dash-pets').innerHTML =
    resumoStatus(dados.pets_do_dia) + listaAgendamentos(dados.pets_do_dia, 'Nenhum pet agendado para hoje.');

  const prox = dados.proximos;
  root.querySelector('#dash-prox').innerHTML = prox.length
    ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Pet</th><th>Cliente</th><th>Serviços</th></tr></thead><tbody>
      ${prox.map((a) => `<tr>
        <td class="nowrap">${fmtDate(a.data_agendamento)}</td>
        <td><strong>${esc(a.pet_nome || 'Pet não informado')}</strong> ${tipoBadge(a)}</td>
        <td>${esc(a.cliente_nome || '—')}</td><td>${esc(a.servicos || '—')}</td></tr>`).join('')}
      </tbody></table></div>`
    : vazio('Nenhum agendamento futuro.', 'calendar');
}

async function carregar(root) {
  try { dados = await api.get('/api/dashboard'); desenhar(root); } catch (e) { erro(e); }
}

export async function render(root) {
  root.innerHTML = `
    <div class="page-head"><div><h1>Início</h1><div class="dash-date" id="dash-data"></div></div>
      <a class="btn btn-primary" href="#/agenda">${icon('calendar', 16)} Abrir agenda</a></div>
    <div class="cards" id="dash-cards"></div>
    <div id="dash-lembretes" style="margin-bottom:1rem"></div>
    <div class="grid-2">
      <section class="panel"><div class="panel-head"><h2>Pets do dia</h2><a href="#/agenda">Ver agenda</a></div><div id="dash-pets"></div></section>
      <section class="panel"><div class="panel-head"><h2>Próximos agendamentos</h2></div><div id="dash-prox"></div></section>
    </div>`;
  await carregar(root);
  if (dados) {
    const [y, m, d] = dados.hoje.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const semana = dt.toLocaleDateString('pt-BR', { weekday: 'long' });
    const longa = dt.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
    root.querySelector('#dash-data').innerHTML = `<span class="dd-icon">${icon('calendar', 26)}</span>
      <span><div class="dd-week">Hoje, ${esc(semana)}</div><div class="dd-full">${esc(longa)}</div></span>`;
  }
  ligarAcoesStatus(root.querySelector('#dash-pets'), (id) => dados && dados.pets_do_dia.find((a) => a.id === id), () => carregar(root));
  timer = setInterval(() => { if (!document.querySelector('.modal-overlay')) carregar(root); }, 45000);
}

export function destroy() { clearInterval(timer); timer = null; }
