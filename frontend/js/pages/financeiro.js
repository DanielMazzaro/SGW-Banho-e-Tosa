// Financeiro: receita dos atendimentos COMUNS (concluídos e já passados) e receita de PACOTES, em seções separadas.
// O total geral estimado soma comuns + pacotes já recebidos (não inclui o que ainda falta receber).
import { api } from '../api.js';
import { esc, fmtMoney, fmtDate, erro, vazio, icon } from '../ui.js';

let root;
let ano = null;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const rotuloMes = (ref) => `${MESES[Number(ref.slice(5, 7)) - 1]} de ${ref.slice(0, 4)}`;
const qtd = (n, s = 'atendimento') => `${n} ${s}${n === 1 ? '' : 's'}`;

export async function render(el) {
  root = el;
  ano = null;
  root.innerHTML = `
    <div class="page-head"><div><h1>Financeiro</h1>
      <p class="muted">Receitas separadas por origem. Um atendimento comum só entra na receita depois de <strong>concluído</strong> e com a data já passada.</p></div></div>
    <div id="avisos"></div>
    <section class="fin-secao"><h2>Total geral estimado</h2>
      <p class="sub">Estimativa do mês atual: atendimentos comuns + pacotes já recebidos. Não inclui valores de pacotes a receber.</p>
      <div class="kpis" id="k-total"></div></section>
    <section class="fin-secao"><h2>Atendimentos comuns</h2>
      <p class="sub">Somente atendimentos comuns concluídos em dias anteriores a hoje. Sessões de pacote não entram aqui.</p>
      <div class="kpis" id="k-comuns"></div>
      <div class="panel" style="margin-top:.85rem"><div class="panel-head"><h2>Semanas já fechadas do mês atual</h2></div><div id="semanas-mes"></div></div></section>
    <section class="fin-secao"><h2>Receita de pacotes</h2>
      <p class="sub">Contada no mês em que o pagamento foi registrado. Os valores a receber incluem meses anteriores em atraso e o banho extra.</p>
      <div class="kpis" id="k-pacotes"></div></section>
    <section class="fin-secao"><div class="panel-head"><div><h2 style="margin:0">Histórico mensal</h2>
      <p class="sub" style="margin:.15rem 0 0">Cada mês mostra comuns, pacotes e o total estimado.</p></div>
      <select id="f-ano" style="width:auto" aria-label="Ano"></select></div><div id="historico"></div></section>`;
  root.onchange = (e) => { if (e.target.id === 'f-ano') { ano = e.target.value; carregarHistorico(); } };
  await carregar();
}

export function destroy() { /* nada a limpar */ }

function kpi(rotulo, valor, nota, tom = '') {
  return `<div class="kpi ${tom}"><div class="k-label">${rotulo}</div><div class="k-value">${valor}</div><div class="k-note">${nota || ''}</div></div>`;
}

async function carregar() {
  try {
    const r = await api.get('/api/financeiro/resumo');
    const pend = r.pendencias || [];
    root.querySelector('#avisos').innerHTML = pend.length
      ? `<div class="banner-aviso">${icon('clock', 16)}<span><strong>${pend.reduce((s, p) => s + p.quantidade, 0)} atendimento(s) de dias anteriores ainda não foram concluídos nem cancelados</strong>
         e por isso não entram na receita: ${pend.slice(0, 8).map((p) => `<a href="#/agenda?dia=${p.data}">${fmtDate(p.data)} (${p.quantidade})</a>`).join(', ')}${pend.length > 8 ? '…' : ''}.
         A semana só fecha quando todos forem resolvidos.</span></div>` : '';
    const p = r.pacotes;
    root.querySelector('#k-total').innerHTML = [
      kpi(`Estimado em ${rotuloMes(r.mes_atual.mes_ref)}`, fmtMoney(r.estimado_mes),
        `Comuns ${fmtMoney(r.mes_atual.total)} + pacotes recebidos ${fmtMoney(p.recebido_mes)}`, 'destaque'),
    ].join('');
    root.querySelector('#k-comuns').innerHTML = [
      kpi('Semana atual', fmtMoney(r.semana_atual.total), `${fmtDate(r.semana_atual.inicio)} a ${fmtDate(r.semana_atual.fim)} · ${qtd(r.semana_atual.quantidade)}`),
      kpi('Mês atual', fmtMoney(r.mes_atual.total), `${esc(rotuloMes(r.mes_atual.mes_ref))} · ${qtd(r.mes_atual.quantidade)}`, 'ok'),
    ].join('');
    root.querySelector('#k-pacotes').innerHTML = [
      kpi('Recebido no mês', fmtMoney(p.recebido_mes), qtd(p.recebido_mes_qtd, 'pagamento'), 'ok'),
      kpi('Recebido (total)', fmtMoney(p.recebido_total), 'Todos os pagamentos registrados'),
      kpi('A receber', fmtMoney(p.a_receber_total), `${qtd(p.a_receber_qtd, 'mês')} em aberto${p.atrasado_qtd ? ` · ${fmtMoney(p.atrasado_total)} em atraso (${p.atrasado_qtd})` : ''}`, 'warn'),
    ].join('');
    const fechadas = r.mes_atual.semanas_fechadas;
    root.querySelector('#semanas-mes').innerHTML = fechadas.length ? tabelaSemanas(fechadas)
      : vazio('Nenhuma semana deste mês foi fechada ainda.', 'dollar');
    const sel = root.querySelector('#f-ano');
    const anos = [...new Set([...r.anos, r.hoje.slice(0, 4)])].sort().reverse();
    ano = ano || anos[0];
    sel.innerHTML = anos.map((a) => `<option value="${a}" ${a === ano ? 'selected' : ''}>${a}</option>`).join('');
    await carregarHistorico();
  } catch (e) { erro(e); }
}

function addSeis(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 6)).toISOString().slice(0, 10);
}

function tabelaSemanas(semanas) {
  return `<div class="table-wrap"><table><thead><tr><th>Período</th><th>Atendimentos</th><th class="right">Total</th></tr></thead><tbody>
    ${semanas.map((s) => `<tr><td>${fmtDate(s.periodo_inicio)} a ${fmtDate(s.periodo_fim)}${s.semana_inicio !== s.periodo_inicio || s.periodo_fim !== addSeis(s.semana_inicio) ? ' <span class="muted small">(semana dividida entre dois meses)</span>' : ''}</td>
      <td>${s.quantidade}</td><td class="right nowrap"><strong>${fmtMoney(s.total)}</strong></td></tr>`).join('')}</tbody></table></div>`;
}

function valor(rotulo, v, cls = '') {
  return `<div class="mv ${cls}"><small>${rotulo}</small><strong>${fmtMoney(v)}</strong></div>`;
}

async function carregarHistorico() {
  try {
    const h = await api.get('/api/financeiro/historico', { ano });
    const box = root.querySelector('#historico');
    if (!h.meses.length) { box.innerHTML = vazio(`Nenhuma receita registrada em ${h.ano}.`, 'dollar'); return; }
    const totComuns = h.meses.reduce((s, m) => s + m.comuns.total, 0);
    const totPac = h.meses.reduce((s, m) => s + m.pacotes.recebido, 0);
    box.innerHTML = `<div class="kpis" style="margin-bottom:.85rem">
        ${kpi(`Comuns em ${esc(h.ano)}`, fmtMoney(totComuns), '')}
        ${kpi(`Pacotes recebidos em ${esc(h.ano)}`, fmtMoney(totPac), '')}
        ${kpi(`Total estimado em ${esc(h.ano)}`, fmtMoney(totComuns + totPac), '', 'ok')}</div>
      ${h.meses.map((m) => `<details class="mes" ${m.atual ? 'open' : ''}>
        <summary><span><span class="mes-nome">${esc(rotuloMes(m.mes_ref))}</span>
          ${m.atual ? '<span class="badge b-info">Mês atual</span>' : (m.comuns.fechado ? '<span class="badge b-neutral">Fechado</span>' : '<span class="badge b-warn">Em aberto</span>')}</span>
          <span class="mes-valores">${valor('Comuns', m.comuns.total)}${valor('Pacotes', m.pacotes.recebido)}${valor('Total estimado', m.total_estimado, 'total')}</span></summary>
        <div class="mes-corpo">
          <h4>Atendimentos comuns <span class="muted small">(${qtd(m.comuns.quantidade)})</span></h4>
          ${m.comuns.semanas.length ? tabelaSemanas(m.comuns.semanas) : '<p class="muted small">Nenhuma semana fechada neste mês.</p>'}
          ${m.comuns.aberto ? `<p class="muted small">Ainda em aberto (semana não fechada): ${fmtMoney(m.comuns.aberto.total)} em ${qtd(m.comuns.aberto.quantidade)}.</p>` : ''}
          <h4>Pacotes recebidos <span class="muted small">(${qtd(m.pacotes.quantidade, 'pagamento')})</span></h4>
          ${m.pacotes.itens.length ? `<div class="table-wrap"><table><thead><tr><th>Pagamento</th><th>Cliente</th><th>Pet</th><th>Mês do pacote</th><th class="right">Valor</th></tr></thead><tbody>
            ${m.pacotes.itens.map((i) => `<tr><td class="nowrap">${fmtDate(i.data_pagamento)}</td><td>${esc(i.cliente_nome)}</td><td>${esc(i.pet_nome)}</td>
              <td class="nowrap">${i.ciclo_inicio ? `${fmtDate(i.ciclo_inicio)} a ${fmtDate(i.ciclo_fim)}` : '—'}</td><td class="right nowrap"><strong>${fmtMoney(i.valor)}</strong></td></tr>`).join('')}
            </tbody></table></div>` : '<p class="muted small">Nenhum pagamento de pacote neste mês.</p>'}
        </div></details>`).join('')}`;
  } catch (e) { erro(e); }
}
