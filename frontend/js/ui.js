import { api } from './api.js';

/* ---------- Texto e formatação ---------- */
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmtDate = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
export const fmtTime = (s) => (s ? s.slice(0, 5) : '');
export const fmtDateTime = (s) => (s ? `${fmtDate(s)} ${s.slice(11, 16)}` : '—');
export const fmtMoney = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
export function fmtPhone(d) {
  const n = String(d || '').replace(/\D/g, '');
  if (!n) return '';
  const l = n.length > 11 && n.startsWith('55') ? n.slice(2) : n;
  if (l.length === 11) return `(${l.slice(0, 2)}) ${l.slice(2, 7)}-${l.slice(7)}`;
  if (l.length === 10) return `(${l.slice(0, 2)}) ${l.slice(2, 6)}-${l.slice(6)}`;
  return n;
}
export function mascaraTelefone(input) {
  input.addEventListener('input', () => {
    const n = input.value.replace(/\D/g, '').slice(0, 11);
    let v = n;
    if (n.length > 10) v = `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    else if (n.length > 6) v = `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
    else if (n.length > 2) v = `(${n.slice(0, 2)}) ${n.slice(2)}`;
    input.value = v;
  });
}

const p2 = (n) => String(n).padStart(2, '0');
const dstr = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hoje = () => dstr(new Date());
export function addDias(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return dstr(new Date(y, m - 1, d + n));
}
export function inicioSemana(s) {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return addDias(s, -((dt.getDay() + 6) % 7)); // segunda-feira
}
export function nomeDia(s, opts = { weekday: 'long', day: '2-digit', month: '2-digit' }) {
  const [y, m, d] = s.split('-').map(Number);
  return new Intl.DateTimeFormat('pt-BR', opts).format(new Date(y, m - 1, d));
}

export const debounce = (fn, ms = 250) => {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};

/* ---------- Ícones ---------- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clipboard: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
  package: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  dollar: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  paw: '<circle cx="5" cy="11" r="2"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="19" cy="11" r="2"/><path d="M12 12c-3 0-6 3.5-6 6 0 2 1.7 2.5 3 2.5 1.2 0 2-.5 3-.5s1.8.5 3 .5c1.3 0 3-.5 3-2.5 0-2.5-3-6-6-6z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  history: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
};
export function icon(nome, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[nome] || ''}</svg>`;
}

/* ---------- Selos de situação ---------- */
const SELOS = {
  agendado: ['Agendado', 'b-info'],
  em_andamento: ['Em andamento', 'b-warn'],
  concluido: ['Concluído', 'b-ok'],
  cancelado: ['Cancelado', 'b-danger'],
  desmarcado: ['Desmarcado', 'b-neutral'],
  pago: ['Pago', 'b-ok'],
  a_receber: ['A receber', 'b-warn'],
  ativo: ['Ativo', 'b-ok'],
  vencendo: ['Vence em breve', 'b-warn'],
  vencido: ['Vencido', 'b-danger'],
  esgotado: ['Esgotado', 'b-neutral'],
};
export function badge(status) {
  const [txt, cls] = SELOS[status] || [status, 'b-neutral'];
  return `<span class="badge ${cls}">${esc(txt)}</span>`;
}
export const STATUS_AGENDAMENTO = ['agendado', 'em_andamento', 'concluido', 'cancelado', 'desmarcado'];
export const rotuloStatus = (s) => (SELOS[s] ? SELOS[s][0] : s);

export function tutorHtml(nome, desconhecido) {
  if (!nome) return '<span class="muted">Não informado</span>';
  return desconhecido
    ? `<span class="badge b-neutral" title="Tutor não identificado">${icon('alert', 13)} Desconhecido</span>`
    : esc(nome);
}

export const vazio = (msg, ic = 'paw') => `<div class="empty">${icon(ic, 34)}${esc(msg)}</div>`;

/* ---------- Toast ---------- */
export function toast(msg, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${tipo === 'ok' ? '' : tipo}`;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), tipo === 'erro' ? 6500 : 3500);
}
export const erro = (e) => toast(e && e.message ? e.message : String(e), 'erro');

/* ---------- Modal ---------- */
export function abrirModal(titulo, html, { tamanho = 'md' } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal ${tamanho}" role="dialog" aria-modal="true">
    <div class="modal-head"><h2>${esc(titulo)}</h2>
      <button type="button" class="btn btn-icon" data-fechar aria-label="Fechar">${icon('x')}</button></div>
    <div class="modal-body">${html}</div></div>`;
  document.getElementById('modal-root').appendChild(overlay);
  const fechar = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => {
    const todos = document.querySelectorAll('.modal-overlay');
    if (e.key === 'Escape' && todos[todos.length - 1] === overlay) fechar();
  };
  document.addEventListener('keydown', onKey);
  overlay.querySelectorAll('[data-fechar]').forEach((b) => b.addEventListener('click', fechar));
  const primeiro = overlay.querySelector('input:not([type=hidden]), select, textarea');
  if (primeiro) setTimeout(() => primeiro.focus(), 30);
  return { el: overlay, corpo: overlay.querySelector('.modal-body'), fechar };
}

// Caixa de diálogo com botões; resolve com o "valor" do botão (ou null se fechada).
export function dialogo({ titulo, mensagem, botoes, tamanho = 'sm' }) {
  return new Promise((resolve) => {
    const m = abrirModal(titulo, `<div>${mensagem}</div>
      <div class="modal-actions">
        <button type="button" class="btn" data-fechar>Cancelar</button>
        ${botoes.map((b, i) => `<button type="button" class="btn ${b.classe || ''}" data-i="${i}">${esc(b.texto)}</button>`).join('')}
      </div>`, { tamanho });
    let resolvido = false;
    const fim = (v) => { if (!resolvido) { resolvido = true; resolve(v); } };
    m.el.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
      fim(botoes[Number(b.dataset.i)].valor);
      m.fechar();
    }));
    new MutationObserver(() => { if (!document.body.contains(m.el)) fim(null); })
      .observe(document.getElementById('modal-root'), { childList: true });
  });
}

export async function confirmar(mensagem, { titulo = 'Confirmar', ok = 'Confirmar', perigo = false, html = false } = {}) {
  const r = await dialogo({
    titulo,
    mensagem: html ? mensagem : `<p>${esc(mensagem)}</p>`,
    botoes: [{ texto: ok, valor: true, classe: perigo ? 'btn-danger solid' : 'btn-primary' }],
  });
  return r === true;
}

// Exclui um cadastro; se houver histórico vinculado, oferece desativar.
export async function excluirRegistro({ tipo, nome, url, ativoUrl }) {
  if (!(await confirmar(`Deseja realmente excluir ${tipo} "${nome}"?`, { titulo: `Excluir ${tipo}`, ok: 'Excluir', perigo: true }))) return false;
  try {
    await api.del(url);
    toast(`${tipo[0].toUpperCase()}${tipo.slice(1)} excluído.`);
    return true;
  } catch (e) {
    if (e.dados && e.dados.codigo === 'VINCULOS') {
      const desativar = await confirmar(
        `"${nome}" possui registros vinculados (histórico, agendamentos, pacotes ou receitas) e não pode ser excluído. Deseja desativar o cadastro? Ele deixa de aparecer nas buscas, mas o histórico é preservado.`,
        { titulo: 'Exclusão não permitida', ok: 'Desativar cadastro' }
      );
      if (!desativar) return false;
      try {
        await api.patch(ativoUrl, { ativo: false });
        toast('Cadastro desativado.');
        return true;
      } catch (e2) { erro(e2); return false; }
    }
    erro(e);
    return false;
  }
}

/* ---------- Campo de busca com resultados ---------- */
export function searchBox({ placeholder = 'Pesquisar...', buscar, item, aoSelecionar, vazioMsg = 'Nenhum resultado encontrado.' }) {
  const el = document.createElement('div');
  el.className = 'searchbox';
  el.innerHTML = `<div class="input-icon">${icon('search', 16)}<input type="text" autocomplete="off" placeholder="${esc(placeholder)}"></div><ul class="results" hidden></ul>`;
  const input = el.querySelector('input');
  const ul = el.querySelector('ul');
  let itens = [];
  let seq = 0;
  const mostrar = async () => {
    const n = ++seq;
    let r;
    try { r = await buscar(input.value.trim()); } catch (e) {
      if (n !== seq) return;
      ul.innerHTML = `<li class="empty">${esc(e.message)}</li>`; ul.hidden = false; return;
    }
    if (n !== seq) return;
    itens = r;
    ul.innerHTML = r.length
      ? r.map((x, i) => `<li data-i="${i}">${item(x)}</li>`).join('')
      : `<li class="empty">${esc(vazioMsg)}</li>`;
    ul.hidden = false;
  };
  input.addEventListener('input', debounce(mostrar, 250));
  input.addEventListener('focus', mostrar);
  input.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; }, 150));
  ul.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (!li) return;
    e.preventDefault();
    ul.hidden = true;
    input.value = '';
    aoSelecionar(itens[Number(li.dataset.i)]);
  });
  return { el, input, limpar() { input.value = ''; ul.hidden = true; } };
}

/* Buscas padrão reutilizadas em vários formulários */
export const buscarPets = (extra = {}) => (q) => api.get('/api/pets', { q, limit: 15, ...extra });
export const buscarClientes = () => (q) => api.get('/api/clientes', { q, limit: 15 });
export const itemPet = (p) =>
  `<strong>${esc(p.nome)}</strong> <span class="muted small">${esc([p.especie, p.raca].filter(Boolean).join(' · '))}${p.especie || p.raca ? ' — ' : ''}Tutor: ${esc(p.tutor_nome)}</span>`;
export const itemCliente = (c) =>
  `<strong>${esc(c.nome)}</strong> <span class="muted small">${esc(fmtPhone(c.telefone))}${c.especial ? ' · cadastro especial' : ''}</span>`;


/* Lê os campos de um <form> em objeto (campos vazios viram null). */
export function lerForm(form) {
  const o = {};
  new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' && v.trim() === '' ? null : v; });
  return o;
}

/* ---------- Serviços (todo atendimento inclui banho) ---------- */
export const SERVICOS = ['Banho', 'Tosa', 'Tosa higiênica', 'Hidratação', 'Limpeza de ouvidos', 'Banho terapêutico'];
export const DIAS_SEMANA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

// Caixas de seleção de serviços. O Banho fica sempre marcado e não pode ser desmarcado.
export function servicosHtml(selecionados = ['Banho']) {
  const sel = new Set(selecionados);
  sel.add('Banho');
  return `<div class="svc-grid" data-servicos>${SERVICOS.map((s) => `
    <label class="svc ${s === 'Banho' ? 'fixo' : ''}"><input type="checkbox" value="${esc(s)}" ${sel.has(s) ? 'checked' : ''} ${s === 'Banho' ? 'disabled' : ''}> ${esc(s)}</label>`).join('')}</div>
    <p class="hint">O banho é obrigatório em todo atendimento; os demais serviços são adicionais.</p>`;
}
export function lerServicos(raiz) {
  const marcados = [...raiz.querySelectorAll('[data-servicos] input:checked')].map((i) => i.value);
  return marcados.includes('Banho') ? marcados : ['Banho', ...marcados];
}
// Converte "Banho, Tosa" em lista.
export const listaServicos = (txt) => (txt ? String(txt).split(',').map((x) => x.trim()).filter(Boolean) : []);

export function tipoBadge(a) {
  return a.tipo === 'pacote'
    ? `<span class="badge b-pacote" title="${esc(a.pacote_nome || 'Pacote')}">${icon('package', 12)} Pacote</span>`
    : '<span class="badge b-neutral">Comum</span>';
}
