import { icon, esc } from './ui.js';

const ROTAS = {
  dashboard: { titulo: 'Início', icone: 'home', modulo: () => import('./pages/dashboard.js') },
  agenda: { titulo: 'Agenda', icone: 'calendar', modulo: () => import('./pages/agenda.js') },
  atendimentos: { titulo: 'Atendimentos e Histórico', icone: 'clipboard', modulo: () => import('./pages/atendimentos.js') },
  pacotes: { titulo: 'Controle de Pacotes', icone: 'package', modulo: () => import('./pages/pacotes.js') },
  financeiro: { titulo: 'Financeiro', icone: 'dollar', modulo: () => import('./pages/financeiro.js') },
};

const app = document.getElementById('app');
let paginaAtual = null;
let navegacaoId = 0;

document.getElementById('brand-logo').innerHTML = icon('paw', 24);
document.getElementById('nav').innerHTML = Object.entries(ROTAS)
  .map(([k, r]) => `<a href="#/${k}" data-rota="${k}" title="${esc(r.titulo)}">${icon(r.icone, 20)}<span>${esc(r.titulo)}</span></a>`)
  .join('');

function lerHash() {
  const [caminho, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { rota: ROTAS[caminho] ? caminho : 'dashboard', params: Object.fromEntries(new URLSearchParams(query)) };
}

async function navegar() {
  const id = ++navegacaoId;
  const { rota, params } = lerHash();
  if (paginaAtual && paginaAtual.destroy) paginaAtual.destroy();
  paginaAtual = null;

  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.rota === rota));
  document.title = `${ROTAS[rota].titulo} — Banho & Tosa`;
  app.onclick = app.onchange = app.oninput = app.onsubmit = null;
  app.innerHTML = '<div class="loading">Carregando…</div>';

  try {
    const modulo = await ROTAS[rota].modulo();
    if (id !== navegacaoId) return;
    paginaAtual = modulo;
    app.innerHTML = '';
    await modulo.render(app, params);
  } catch (e) {
    if (id !== navegacaoId) return;
    console.error(e);
    app.innerHTML = `<div class="panel"><h2>Não foi possível carregar a página</h2><p class="muted">${esc(e.message)}</p>
      <button class="btn" onclick="location.reload()">Tentar novamente</button></div>`;
  }
}

window.addEventListener('hashchange', navegar);
if (!location.hash) location.hash = '#/dashboard';
else navegar();
