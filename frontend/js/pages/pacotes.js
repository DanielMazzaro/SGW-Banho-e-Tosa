import { api } from '../api.js';
import {
  esc, icon, badge, fmtDate, fmtMoney, toast, erro, abrirModal, confirmar, lerForm, vazio, hoje, debounce,
  servicosHtml, lerServicos, listaServicos, DIAS_SEMANA, rotuloStatus,
} from '../ui.js';

let root;
let lista = [];
let filtro = { q: '', situacao: '', pagamento: '' };

const FREQ = { semanal: 'Toda semana', quinzenal: 'A cada 15 dias' };
const SITUACAO = { ativo: ['Ativo', 'b-ok'], encerrado: ['Encerrado', 'b-neutral'], legado: ['Pacote antigo', 'b-neutral'] };
const BASE = { semanal: 4, quinzenal: 2 };
const seloSituacao = (s) => { const [t, c] = SITUACAO[s] || [s, 'b-neutral']; return `<span class="badge ${c}">${t}</span>`; };
const seloPagamento = (p) => {
  const dt = p.ciclo_atual ? p.ciclo_atual.data_pagamento : p.data_pagamento;
  const atraso = p.atrasados && p.atrasados.qtd
    ? `<br><span class="badge b-danger" title="Meses anteriores sem pagamento">Atrasado: ${fmtMoney(p.atrasados.valor)}</span>` : '';
  return (p.pago
    ? `<span class="badge b-ok">Pago</span>${dt ? `<br><span class="muted small">${fmtDate(dt)}</span>` : ''}`
    : '<span class="badge b-warn">Pendente</span>') + atraso;
};
const textoCiclo = (c) => (c ? `${fmtDate(c.inicio)} a ${fmtDate(c.fim)}` : '—');
const textoBanhos = (c) => (c ? `${c.banhos} banho${c.banhos === 1 ? '' : 's'}${c.extra_qtd ? ` <span class="badge b-warn" title="Cobrar banho extra">+${c.extra_qtd} extra</span>` : ''}` : '—');

// Prévia (somente visual) do primeiro mês: mesmo dia da semana, de 7 em 7 ou de 14 em 14 dias, com a regra do banho extra.
function previa(freq, dia, ini) {
  if (!freq || dia === '' || !ini) return null;
  const [y, m, d] = ini.split('-').map(Number);
  const ult = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const fimMs = Date.UTC(y, m, Math.min(d, new Date(Date.UTC(y, m + 1, 0)).getUTCDate())) - 86400000; // início + 1 mês − 1 dia
  let t = Date.UTC(y, m - 1, d);
  t += ((Number(dia) - new Date(t).getUTCDay() + 7) % 7) * 86400000;
  const passo = (freq === 'quinzenal' ? 14 : 7) * 86400000;
  const datas = [];
  for (; t <= fimMs; t += passo) datas.push(new Date(t).toISOString().slice(0, 10));
  return { datas, fim: new Date(fimMs).toISOString().slice(0, 10), extra: Math.max(0, datas.length - BASE[freq]), ult };
}

export async function render(el) {
  root = el;
  lista = []; filtro = { q: '', situacao: '', pagamento: '' };
  root.innerHTML = `
    <div class="page-head"><div><h1>Controle de Pacotes</h1>
      <p class="muted">Clientes com pacote recorrente. Cada mês é gerado e renovado automaticamente na Agenda até o pacote ser encerrado.</p></div>
      <button class="btn btn-primary" data-act="novo">${icon('plus', 16)} Cadastrar Cliente</button></div>
    <section class="panel">
      <div class="filters">
        <div class="grow"><label for="f-q">Pesquisar cliente ou pet</label><div class="input-icon">${icon('search', 16)}<input id="f-q" type="search" placeholder="Digite um nome…"></div></div>
        <div><label for="f-sit">Situação</label><select id="f-sit"><option value="">Todas</option><option value="ativo">Ativos</option><option value="encerrado">Encerrados</option></select></div>
        <div><label for="f-pag">Pagamento</label><select id="f-pag"><option value="">Todos</option><option value="pago">Pagos</option><option value="pendente">Pendentes</option></select></div>
      </div>
      <div id="tabela"></div>
    </section>`;
  root.onclick = tratarClique;
  root.oninput = debounce((e) => { if (e.target.id === 'f-q') { filtro.q = e.target.value.trim(); carregar(); } }, 300);
  root.onchange = (e) => {
    if (e.target.id === 'f-sit') filtro.situacao = e.target.value;
    else if (e.target.id === 'f-pag') filtro.pagamento = e.target.value;
    else return;
    carregar();
  };
  await carregar();
}

export function destroy() { /* nada a limpar */ }

async function carregar() {
  try {
    lista = await api.get('/api/pacotes', filtro);
    root.querySelector('#tabela').innerHTML = lista.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Cliente</th><th>Pet</th><th>Serviço</th><th>Frequência</th><th>Mês atual</th><th>Banhos</th><th>Valor do mês</th><th>Situação</th><th>Pagamento</th><th></th></tr></thead><tbody>
      ${lista.map((p) => `<tr>
        <td><strong>${esc(p.cliente_nome)}</strong></td>
        <td>${esc(p.pet_nome)}${p.raca ? `<br><span class="muted small">${esc(p.raca)}</span>` : ''}</td>
        <td>${p.servicos ? esc(p.servicos) : '<span class="badge b-neutral">Pacote antigo</span>'}</td>
        <td>${p.frequencia ? `${FREQ[p.frequencia]}<br><span class="muted small">${DIAS_SEMANA[p.dia_semana]}</span>` : '—'}</td>
        <td class="nowrap">${p.legado ? `Início ${fmtDate(p.data_inicio)}` : textoCiclo(p.ciclo_atual)}</td>
        <td class="nowrap">${textoBanhos(p.ciclo_atual)}</td>
        <td class="nowrap"><strong>${fmtMoney(p.valor_mes)}</strong>${p.ciclo_atual && p.ciclo_atual.extra_qtd ? `<br><span class="muted small">${fmtMoney(p.ciclo_atual.valor_base)} + ${fmtMoney(p.ciclo_atual.valor_extra)} extra</span>` : ''}</td>
        <td>${seloSituacao(p.situacao)}</td><td>${seloPagamento(p)}</td>
        <td class="right nowrap">
          <button class="btn btn-sm btn-icon" data-act="detalhes" data-id="${p.id}" title="Consultar cliente, pet e meses">${icon('eye', 15)}</button>
          <button class="btn btn-sm btn-icon" data-act="editar" data-id="${p.id}" title="Editar pacote">${icon('edit', 15)}</button>
          ${p.pago ? '' : `<button class="btn btn-sm" data-act="pagar" data-id="${p.id}" title="Marcar o mês atual como pago">${icon('check', 14)} Pago</button>`}
          ${p.encerrado || p.legado ? '' : `<button class="btn btn-sm" data-act="encerrar" data-id="${p.id}" title="Parar a renovação automática">Encerrar</button>`}
          <button class="btn btn-sm btn-icon btn-danger" data-act="excluir" data-id="${p.id}" title="Excluir pacote">${icon('trash', 15)}</button>
        </td></tr>`).join('')}</tbody></table></div>` : vazio('Nenhum pacote cadastrado.', 'package');
  } catch (e) { erro(e); }
}

async function tratarClique(e) {
  const act = e.target.closest('[data-act]');
  if (!act) return null;
  const id = Number(act.dataset.id);
  const p = lista.find((x) => x.id === id);
  switch (act.dataset.act) {
    case 'novo': return formPacote(null);
    case 'editar': return formPacote(p);
    case 'detalhes': return detalhes(id);
    case 'pagar': return pagar(p);
    case 'encerrar': return encerrar(p);
    case 'pagarciclo': return pagarCiclo(Number(act.dataset.pacote), Number(act.dataset.ciclo));
    case 'excluir': return excluir(p);
    default: return null;
  }
}

/* ---------- Cadastrar / editar ---------- */
function formPacote(p) {
  const m = abrirModal(p ? 'Editar pacote' : 'Cadastrar Cliente', `
    <form class="form-grid" autocomplete="off">
      <div class="field"><label>Nome do cliente *</label><input name="cliente_nome" required maxlength="150" value="${esc(p ? p.cliente_nome : '')}"></div>
      <div class="field"><label>Endereço</label><input name="endereco" maxlength="255" value="${esc(p ? p.endereco : '')}"></div>
      <div class="field"><label>Nome do pet *</label><input name="pet_nome" required maxlength="100" value="${esc(p ? p.pet_nome : '')}"></div>
      <div class="field"><label>Raça</label><input name="raca" maxlength="80" value="${esc(p ? p.raca : '')}"></div>
      <div class="field span2"><label>Serviço *</label>${servicosHtml(p ? listaServicos(p.servicos) : ['Banho'])}</div>
      <div class="field"><label>Tipo de pacote *</label><select name="frequencia" required>
        <option value="">Selecione…</option>
        ${Object.entries(FREQ).map(([k, v]) => `<option value="${k}" ${p && p.frequencia === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label>Dia da semana *</label><select name="dia_semana" required>
        <option value="">Selecione…</option>
        ${DIAS_SEMANA.map((d, i) => `<option value="${i}" ${p && p.dia_semana === i ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
      <div class="field"><label>Preço (R$) *</label><input type="number" name="valor" required min="0" step="0.01" value="${p ? esc(p.valor) : ''}">
        <p class="hint">Valor mensal: cobre 4 banhos (semanal) ou 2 (quinzenal).</p></div>
      <div class="field"><label>Data de início *</label><input type="date" name="data_inicio" required value="${esc(p ? p.data_inicio : hoje())}" ${p ? 'readonly' : ''}>
        ${p ? '<p class="hint">A data de início não pode ser alterada.</p>' : '<p class="hint">Os agendamentos são gerados até 1 mês depois e renovados sozinhos todo mês.</p>'}</div>
      <div class="info-box span2" id="previa">Informe tipo, dia da semana e data de início para ver os atendimentos do primeiro mês.</div>
      ${p ? '<p class="hint span2">Ao salvar, somente os agendamentos futuros ainda "agendado" são ajustados. O novo preço vale para o mês em aberto; atendimentos já realizados e o histórico não são alterados.</p>' : ''}
      <div class="modal-actions span2"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn btn-primary">${p ? 'Salvar alterações' : 'Cadastrar'}</button></div>
    </form>`, { tamanho: 'lg' });
  const form = m.el.querySelector('form');
  const atualizarPrevia = () => {
    const f = form.elements;
    const caixa = m.el.querySelector('#previa');
    const pv = previa(f.frequencia.value, f.dia_semana.value, f.data_inicio.value);
    if (!pv) return;
    const base = BASE[f.frequencia.value];
    caixa.innerHTML = pv.datas.length
      ? `<strong>${pv.datas.length} banho${pv.datas.length === 1 ? '' : 's'}</strong> no primeiro mês (até ${fmtDate(pv.fim)}): ${pv.datas.slice(0, 6).map(fmtDate).join(', ')}${pv.datas.length > 6 ? ` … ${fmtDate(pv.datas[pv.datas.length - 1])}` : ''}
         ${pv.extra ? `<br><strong>Atenção:</strong> este mês tem ${pv.extra} banho extra (o preço cobre ${base}). Será cobrado ${pv.extra} × (preço ÷ ${base}) a mais.` : ''}`
      : 'Nenhuma data nesse dia da semana dentro do primeiro mês.';
  };
  form.addEventListener('change', atualizarPrevia);
  atualizarPrevia();
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter; btn.disabled = true;
    try {
      const body = { ...lerForm(form), servicos: lerServicos(m.el) };
      if (p) {
        const r = await api.put(`/api/pacotes/${p.id}`, body);
        toast(`Pacote atualizado. Agendamentos futuros: ${r.criados} criado(s), ${r.removidos} removido(s).`);
      } else {
        const r = await api.post('/api/pacotes', body);
        toast(`Cliente cadastrado. ${r.sessoes_criadas} agendamento(s) gerado(s) na Agenda.`);
      }
      m.fechar(); carregar();
    } catch (err) { erro(err); btn.disabled = false; }
  });
}

/* ---------- Consultar cliente / pet ---------- */
async function detalhes(id) {
  try {
    const p = await api.get(`/api/pacotes/${id}`);
    const h = hoje();
    const futuras = p.sessoes.filter((s) => s.data_agendamento >= h);
    const passadas = p.sessoes.filter((s) => s.data_agendamento < h);
    abrirModal(`${p.pet_nome} — ${p.cliente_nome}`, `
      <h3>Cliente</h3>
      <dl class="kv"><dt>Nome</dt><dd>${esc(p.cliente_nome)}</dd><dt>Endereço</dt><dd>${esc(p.endereco) || '—'}</dd></dl>
      <h3 style="margin-top:1rem">Pet</h3>
      <dl class="kv"><dt>Nome</dt><dd>${esc(p.pet_nome)}</dd><dt>Raça</dt><dd>${esc(p.raca) || '—'}</dd></dl>
      <h3 style="margin-top:1rem">Pacote</h3>
      <dl class="kv">
        <dt>Serviço</dt><dd>${esc(p.servicos || '—')}</dd>
        <dt>Frequência</dt><dd>${p.frequencia ? `${FREQ[p.frequencia]} · ${DIAS_SEMANA[p.dia_semana]}` : 'Pacote antigo (sem recorrência)'}</dd>
        <dt>Preço</dt><dd>${fmtMoney(p.valor)}</dd>
        <dt>Início</dt><dd>${fmtDate(p.data_inicio)}</dd>
        ${p.ciclo_atual ? `<dt>Mês atual</dt><dd>${textoCiclo(p.ciclo_atual)} · ${textoBanhos(p.ciclo_atual)}</dd>` : ''}
        <dt>Situação</dt><dd>${seloSituacao(p.situacao)}</dd>
        <dt>Pagamento</dt><dd>${seloPagamento(p)}</dd>
        <dt>Atendimentos</dt><dd>${p.sessoes_concluidas} concluído(s) de ${p.sessoes_total} gerado(s)</dd>
      </dl>
      ${p.ciclos && p.ciclos.length ? `<h3 style="margin-top:1rem">Meses do pacote</h3>
        <div class="table-wrap"><table><thead><tr><th>Mês</th><th>Banhos</th><th class="right">Valor</th><th>Pagamento</th></tr></thead><tbody>
        ${[...p.ciclos].reverse().map((c) => `<tr class="ciclo-linha ${!c.pago && c.numero < p.ciclo_atual.numero ? 'atrasado' : ''}">
          <td class="nowrap">${textoCiclo(c)}</td><td>${textoBanhos(c)}</td>
          <td class="right nowrap">${fmtMoney(c.valor_a_cobrar)}</td>
          <td>${c.pago ? `<span class="badge b-ok">Pago</span> <span class="muted small">${fmtDate(c.data_pagamento)}</span>`
            : `<span class="badge ${c.numero < p.ciclo_atual.numero ? 'b-danger' : 'b-warn'}">${c.numero < p.ciclo_atual.numero ? 'Atrasado' : 'Pendente'}</span>
               <button class="btn btn-sm" data-act="pagarciclo" data-pacote="${p.id}" data-ciclo="${c.id}">Marcar como pago</button>`}</td></tr>`).join('')}
        </tbody></table></div>` : ''}
      <h3 style="margin-top:1rem">Próximos atendimentos</h3>
      ${futuras.length ? `<div class="chips">${futuras.slice(0, 12).map((s) => `<span class="badge ${s.status === 'agendado' ? 'b-info' : 'b-neutral'}" title="${esc(rotuloStatus(s.status))}">${fmtDate(s.data_agendamento)}</span>`).join('')}${futuras.length > 12 ? `<span class="muted small">+${futuras.length - 12}</span>` : ''}</div>` : '<p class="muted">Nenhum atendimento futuro.</p>'}
      ${passadas.length ? `<p class="muted small">${passadas.length} atendimento(s) anteriores registrados no histórico.</p>` : ''}
      <div class="modal-actions"><button class="btn btn-primary" data-fechar>Fechar</button></div>`, { tamanho: 'lg' });
  } catch (e) { erro(e); }
}

async function pagar(p) {
  const c = p.ciclo_atual;
  const msg = c
    ? `Marcar o mês ${textoCiclo(c)} do pacote de ${p.pet_nome} (${p.cliente_nome}) como pago — ${fmtMoney(c.valor_total)}${c.extra_qtd ? ` (inclui ${fmtMoney(c.valor_extra)} de banho extra)` : ''}?`
    : `Marcar o pacote de ${p.pet_nome} (${p.cliente_nome}) como pago — ${fmtMoney(p.valor)}?`;
  if (!(await confirmar(msg, { titulo: 'Marcar como pago', ok: 'Marcar como pago' }))) return;
  try { await api.patch(`/api/pacotes/${p.id}/pagar`, {}); toast('Pagamento registrado.'); carregar(); } catch (e) { erro(e); carregar(); }
}

async function pagarCiclo(pacoteId, cicloId) {
  try {
    await api.patch(`/api/pacotes/${pacoteId}/ciclos/${cicloId}/pagar`, {});
    toast('Pagamento registrado.');
    document.querySelector('.modal-overlay [data-fechar]')?.click();
    carregar(); detalhes(pacoteId);
  } catch (e) { erro(e); }
}

async function encerrar(p) {
  if (!(await confirmar(
    `Encerrar o pacote de ${p.pet_nome} (${p.cliente_nome})? A renovação automática para e os agendamentos futuros ainda "agendado" são removidos. O histórico e os pagamentos são mantidos.`,
    { titulo: 'Encerrar pacote', ok: 'Encerrar', perigo: true }))) return;
  try { await api.patch(`/api/pacotes/${p.id}/encerrar`, {}); toast('Pacote encerrado.'); carregar(); } catch (e) { erro(e); }
}

async function excluir(p) {
  if (!(await confirmar(
    `Excluir o pacote de ${p.pet_nome} (${p.cliente_nome})? Os agendamentos futuros ainda "agendado" serão removidos. O histórico de atendimentos e os registros financeiros são mantidos.`,
    { titulo: 'Excluir pacote', ok: 'Excluir', perigo: true }))) return;
  try { await api.del(`/api/pacotes/${p.id}`); toast('Pacote excluído.'); carregar(); } catch (e) { erro(e); }
}
