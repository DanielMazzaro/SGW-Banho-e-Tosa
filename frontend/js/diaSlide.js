// Navegação por dias em formato de slides (setas), usada na Agenda e no Histórico.
import { icon, esc, nomeDia, hoje, addDias, fmtDate } from './ui.js';

export function cabecalhoDia(data, { max = null } = {}) {
  const ehHoje = data === hoje();
  const bloqueiaProx = max && data >= max;
  return `<div class="day-nav">
    <button class="btn day-arrow" data-nav="-1" aria-label="Dia anterior" title="Dia anterior">${icon('left', 26)}</button>
    <div class="day-title">
      <div class="day-week">${esc(nomeDia(data, { weekday: 'long' }))}${ehHoje ? ' <span class="badge b-info">Hoje</span>' : ''}</div>
      <div class="day-date">${esc(nomeDia(data, { day: '2-digit', month: 'long', year: 'numeric' }))}</div>
    </div>
    <button class="btn day-arrow" data-nav="1" aria-label="Próximo dia" title="Próximo dia" ${bloqueiaProx ? 'disabled' : ''}>${icon('right', 26)}</button>
  </div>
  <div class="day-tools">
    <button class="btn btn-sm" data-nav="hoje">Hoje</button>
    <label class="day-jump">Ir para <input type="date" data-nav-data value="${data}" ${max ? `max="${max}"` : ''}></label>
  </div>`;
}

// Interpreta um clique/mudança nos controles do cabeçalho. Devolve a nova data ou null.
export function novaData(e, atual, { max = null } = {}) {
  let d = null;
  const nav = e.target.closest('[data-nav]');
  if (nav && e.type === 'click') {
    if (nav.dataset.nav === 'hoje') d = hoje();
    else d = addDias(atual, Number(nav.dataset.nav));
  } else if (e.target.matches('[data-nav-data]') && e.type === 'change' && e.target.value) {
    d = e.target.value;
  }
  if (d && max && d > max) d = max;
  return d;
}

// Animação de "slide" ao trocar de dia: direção -1 (volta) ou 1 (avança).
export function animar(el, direcao) {
  el.classList.remove('slide-in-right', 'slide-in-left');
  void el.offsetWidth; // reinicia a animação
  if (direcao) el.classList.add(direcao > 0 ? 'slide-in-right' : 'slide-in-left');
}

export const rotuloPeriodo = (ini, fim) => `${fmtDate(ini)} a ${fmtDate(fim)}`;
