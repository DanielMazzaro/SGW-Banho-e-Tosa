import { api } from '../api.js';
import {
  esc, icon, badge, fmtDate, fmtTime, fmtMoney, toast, erro, abrirModal, confirmar, lerForm, vazio,
  hoje, addDias, inicioSemana, nomeDia, servicosHtml, lerServicos, listaServicos, tipoBadge,
} from '../ui.js';
import { cartaoAgendamento, resumoStatus, ligarAcoesStatus, textoPreco } from '../petsDoDia.js';
import { cabecalhoDia, novaData, animar, rotuloPeriodo } from '../diaSlide.js';

let root;
let aba = 'dia';
let dataSel = hoje();
let lista = [];
let ultimaData = null;
let timer = null;

export async function render(el, params = {}) {
  root = el;
  aba = 'dia'; dataSel = /^\d{4}-\d{2}-\d{2}$/.test(params.dia || '') ? params.dia : hoje(); lista = []; ultimaData = null;
  root.innerHTML = `
    <div class="page-head"><div><h1>Agenda</h1>
      <p class="muted">Use as setas para navegar entre os dias. Clientes de pacote aparecem automaticamente.</p></div>
      <button class="btn btn-primary" data-act="novo">${icon('plus', 16)} Novo agendamento</button></div>
    <div class="tabs" id="abas"></div>
    <div id="conteudo"></div>`;
  root.onclick = tratarEvento;
  root.onchange = tratarEvento;
  ligarAcoesStatus(root.querySelector('#conteudo'), (id) => lista.find((a) => a.id === id), () => carregar());
  await carregar();
  timer = setInterval(() => { if (!document.querySelector('.modal-overlay')) carregar(0, true); }, 60000);
}

export function destroy() { clearInterval(timer); timer = null; }

function desenharAbas() {
  root.querySelector('#abas').innerHTML = [['dia', 'Agenda diária'], ['semana', 'Agenda semanal']]
    .map(([k, t]) => `<button data-aba="${k}" class="${k === aba ? 'active' : ''}">${t}</button>`).join('');
}

// direcao: -1 / 1 anima o "slide" ao trocar de dia; silencioso = atualização automática sem animação.
async function carregar(direcao = 0, silencioso = false) {
  desenharAbas();
  const box = root.querySelector('#conteudo');
  try {
    if (aba === 'dia') {
      lista = await api.get('/api/agendamentos', { data: dataSel });
      const visiveis = lista.filter((a) => a.status !== 'desmarcado' || true);
      const pend = dataSel < hoje() ? visiveis.filter((a) => a.tipo === 'comum' && ['agendado', 'em_andamento'].includes(a.status)).length : 0;
      box.innerHTML = `<section class="panel">${cabecalhoDia(dataSel)}
        <div class="slide-area" id="slide">
          ${pend ? `<div class="banner-aviso">${icon('clock', 16)} ${pend} atendimento${pend === 1 ? '' : 's'} deste dia ainda não ${pend === 1 ? 'foi concluído' : 'foram concluídos'}. O valor só entra na receita depois de concluído; marque a situação de cada um.</div>` : ''}
          ${resumoStatus(visiveis)}
          ${visiveis.length
            ? `<div class="pet-list">${visiveis.map((a) => cartaoAgendamento(a, { acoes: true })).join('')}</div>`
            : vazio('Nenhum pet agendado para este dia.', 'calendar')}
        </div></section>`;
      if (!silencioso) animar(box.querySelector('#slide'), direcao);
    } else {
      const ini = inicioSemana(dataSel);
      const fim = addDias(ini, 6);
      lista = await api.get('/api/agendamentos', { de: ini, ate: fim });
      const dias = Array.from({ length: 7 }, (_, i) => addDias(ini, i));
      box.innerHTML = `<section class="panel">
        <div class="day-nav week-nav">
          <button class="btn day-arrow" data-semana="-1" aria-label="Semana anterior">${icon('left', 26)}</button>
          <div class="day-title"><div class="day-week">Semana</div><div class="day-date">${esc(rotuloPeriodo(ini, fim))}</div></div>
          <button class="btn day-arrow" data-semana="1" aria-label="Próxima semana">${icon('right', 26)}</button>
        </div>
        <div class="day-tools"><button class="btn btn-sm" data-semana="hoje">Esta semana</button></div>
        <div class="week slide-area" id="slide">${dias.map((d) => `<div class="week-day ${d === hoje() ? 'today' : ''}">
          <h4><button class="linklike" data-ir-dia="${d}" title="Abrir este dia">${esc(nomeDia(d, { weekday: 'short', day: '2-digit', month: '2-digit' }))}</button></h4>
          ${lista.filter((a) => a.data_agendamento === d).map((a) => `<button class="week-item st-${a.status}" data-act="editar" data-id="${a.id}" title="${esc(a.cliente_nome || '')}">
            <strong>${esc(a.pet_nome || 'Pet')}</strong> ${a.tipo === 'pacote' ? icon('package', 12) : ''}<br>
            <span class="muted">${esc(a.servicos || '')}${a.tipo === 'comum' && a.preco != null ? ` · ${fmtMoney(a.preco)}` : ''}</span></button>`).join('') || '<span class="muted small">—</span>'}
        </div>`).join('')}</div></section>`;
      if (!silencioso) animar(box.querySelector('#slide'), direcao);
    }
  } catch (e) { erro(e); }
}

async function tratarEvento(e) {
  if (e.type === 'change' && !e.target.matches('[data-nav-data]')) return null;
  const ab = e.target.closest('[data-aba]');
  if (ab && e.type === 'click') { aba = ab.dataset.aba; return carregar(); }

  // setas / ir para data (agenda diária)
  const nova = novaData(e, dataSel);
  if (nova) {
    const dir = nova > dataSel ? 1 : nova < dataSel ? -1 : 0;
    dataSel = nova;
    return carregar(dir);
  }
  if (e.type !== 'click') return null;

  const sem = e.target.closest('[data-semana]');
  if (sem) {
    const ini = inicioSemana(dataSel);
    dataSel = sem.dataset.semana === 'hoje' ? hoje() : addDias(ini, 7 * Number(sem.dataset.semana));
    return carregar(sem.dataset.semana === 'hoje' ? 0 : Number(sem.dataset.semana));
  }
  const irDia = e.target.closest('[data-ir-dia]');
  if (irDia) { dataSel = irDia.dataset.irDia; aba = 'dia'; return carregar(); }

  const act = e.target.closest('[data-act]');
  if (!act || ['SELECT', 'INPUT'].includes(act.tagName)) return null;
  const id = Number(act.dataset.id);
  switch (act.dataset.act) {
    case 'novo': return abrirForm(null);
    case 'editar': return abrirForm(lista.find((a) => a.id === id));
    case 'excluir': return excluir(lista.find((a) => a.id === id));
    default: return null;
  }
}

async function excluir(a) {
  if (!(await confirmar(`Excluir o agendamento de ${a.pet_nome || 'pet não informado'}? Esta ação não pode ser desfeita.`,
    { titulo: 'Excluir agendamento', ok: 'Excluir', perigo: true }))) return;
  try { await api.del(`/api/agendamentos/${a.id}`); toast('Agendamento excluído.'); carregar(); } catch (e) { erro(e); }
}

/* ---------- Formulário (agendamento comum: dados digitados direto) ---------- */
function abrirForm(ag) {
  if (ag && ag.tipo === 'pacote') {
    abrirModal('Sessão de pacote', `
      <dl class="kv">
        <dt>Pet</dt><dd>${esc(ag.pet_nome || '—')}</dd><dt>Raça</dt><dd>${esc(ag.raca || '—')}</dd>
        <dt>Cliente</dt><dd>${esc(ag.cliente_nome || '—')}</dd>
        <dt>Data</dt><dd>${fmtDate(ag.data_agendamento)}</dd>
        <dt>Serviços</dt><dd>${esc(ag.servicos || '—')}</dd>
        <dt>Pacote</dt><dd>${esc(ag.pacote_nome || '—')}</dd>
        <dt>Situação</dt><dd>${badge(ag.status)}</dd>
      </dl>
      <p class="hint" style="margin-top:.75rem">Este agendamento foi gerado automaticamente pelo pacote. Para alterar serviços, dia da semana ou período, edite o pacote em Controle de Pacotes. Para pular esta data, mude a situação para Cancelado ou Desmarcado.</p>
      <div class="modal-actions"><a class="btn" href="#/pacotes" data-fechar>Ir para Controle de Pacotes</a><button class="btn btn-primary" data-fechar>Fechar</button></div>`);
    return;
  }
  const m = abrirModal(ag ? 'Editar agendamento' : 'Novo agendamento', `
    <form class="form-grid" autocomplete="off">
      <div class="field"><label>Nome do cliente</label><input name="cliente_nome" maxlength="150" value="${esc(ag ? ag.cliente_nome : '')}"></div>
      <div class="field"><label>Nome do pet</label><input name="pet_nome" maxlength="100" value="${esc(ag ? ag.pet_nome : '')}"></div>
      <div class="field"><label>Raça</label><input name="raca" maxlength="80" value="${esc(ag ? ag.raca : '')}"></div>
      <div class="field"><label>Preço (R$)</label><input type="number" name="preco" min="0" step="0.01" placeholder="0,00" value="${ag && ag.preco != null ? esc(ag.preco) : ''}"></div>
      <div class="field span2"><label>Serviços</label>${servicosHtml(ag ? listaServicos(ag.servicos) : ['Banho'])}</div>
      <div class="field span2"><label>Data</label><input type="date" name="data_agendamento" value="${esc(ag ? ag.data_agendamento : dataSel)}">
        <p class="hint">Preenchida com o dia selecionado na agenda.</p></div>
      <div class="modal-actions span2"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn btn-primary">Salvar</button></div>
    </form>`);
  m.el.querySelector('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter; btn.disabled = true;
    try {
      const body = { ...lerForm(ev.target), servicos: lerServicos(m.el) };
      if (!body.data_agendamento) body.data_agendamento = dataSel;
      if (ag) await api.put(`/api/agendamentos/${ag.id}`, body); else await api.post('/api/agendamentos', body);
      toast(ag ? 'Agendamento atualizado.' : 'Agendamento criado.');
      if (body.data_agendamento !== dataSel) dataSel = body.data_agendamento;
      m.fechar();
      aba = 'dia';
      carregar();
    } catch (err) { erro(err); btn.disabled = false; }
  });
}
