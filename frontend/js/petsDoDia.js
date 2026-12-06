import { api } from './api.js';
import {
  esc, icon, badge, toast, erro, confirmar, fmtMoney, tipoBadge, STATUS_AGENDAMENTO, rotuloStatus,
} from './ui.js';

// Altera a situação de um agendamento (com confirmação para cancelar/desmarcar).
export async function mudarStatus(a, novo) {
  if (novo === a.status) return false;
  if (novo === 'cancelado' || novo === 'desmarcado') {
    const ok = await confirmar(
      novo === 'cancelado' ? 'Cancelar este agendamento?' : 'Desmarcar este agendamento?',
      { titulo: novo === 'cancelado' ? 'Cancelar agendamento' : 'Desmarcar agendamento', ok: 'Confirmar', perigo: true });
    if (!ok) return false;
  }
  try {
    await api.patch(`/api/agendamentos/${a.id}/status`, { status: novo });
    toast(`Situação alterada para "${rotuloStatus(novo)}".`);
    return true;
  } catch (e) { erro(e); return false; }
}

export function seletorStatus(a) {
  return `<select data-act="status" aria-label="Situação">
    ${STATUS_AGENDAMENTO.map((s) => `<option value="${s}" ${s === a.status ? 'selected' : ''}>${rotuloStatus(s)}</option>`).join('')}
  </select>`;
}

// Linha de preço: comum mostra o preço; sessão de pacote é cobrada no pacote.
export function textoPreco(a) {
  if (a.tipo === 'pacote') return `<span class="muted">incluído no pacote</span>`;
  return a.preco !== null && a.preco !== undefined ? `<strong>${fmtMoney(a.preco)}</strong>` : '<span class="muted">preço não informado</span>';
}

export function cartaoAgendamento(a, { acoes = false } = {}) {
  const apagavel = a.tipo === 'comum';
  return `<div class="pet-card st-${a.status}" data-id="${a.id}">
    <label class="pet-check" title="Marcar / desmarcar pet (chegou)">
      <input type="checkbox" data-act="presente" ${a.presente ? 'checked' : ''}>Chegou
    </label>
    <div class="pet-avatar">${icon('paw', 22)}</div>
    <div>
      <div class="pet-nome">${esc(a.pet_nome || 'Pet não informado')} ${tipoBadge(a)}</div>
      <div class="pet-meta">Raça: ${esc(a.raca || 'não informada')}</div>
      <div class="pet-meta">Cliente: ${esc(a.cliente_nome || 'não informado')}</div>
      <div class="pet-meta">${esc(a.servicos || 'Serviços não informados')} · ${textoPreco(a)}</div>
    </div>
    <div class="pet-side">${badge(a.status)}${seletorStatus(a)}
      ${acoes ? `<div class="actions">
        <button class="btn btn-sm btn-icon" data-act="editar" data-id="${a.id}" title="Editar">${icon('edit', 15)}</button>
        ${apagavel ? `<button class="btn btn-sm btn-icon btn-danger" data-act="excluir" data-id="${a.id}" title="Excluir">${icon('trash', 15)}</button>` : ''}
      </div>` : ''}
    </div>
  </div>`;
}

export function listaAgendamentos(lista, mensagemVazia) {
  if (!lista.length) return `<div class="empty">${icon('paw', 34)}${esc(mensagemVazia)}</div>`;
  return `<div class="pet-list">${lista.map((a) => cartaoAgendamento(a)).join('')}</div>`;
}

export function resumoStatus(lista) {
  const c = (s) => lista.filter((a) => a.status === s).length;
  return `<div class="chips">
    <span class="badge b-info">Agendados: ${c('agendado')}</span>
    <span class="badge b-warn">Em andamento: ${c('em_andamento')}</span>
    <span class="badge b-ok">Concluídos: ${c('concluido')}</span>
    <span class="badge b-danger">Cancelados: ${c('cancelado')}</span>
  </div>`;
}

// Liga os eventos (situação e "chegou") de um container com cartões de agendamento.
export function ligarAcoesStatus(container, getItem, recarregar) {
  container.addEventListener('change', async (e) => {
    const alvo = e.target.closest('[data-act="status"], [data-act="presente"]');
    if (!alvo) return;
    const a = getItem(Number(alvo.closest('[data-id]').dataset.id));
    if (!a) return;
    if (alvo.dataset.act === 'status') {
      const ok = await mudarStatus(a, alvo.value);
      if (!ok) alvo.value = a.status;
      else recarregar();
    } else {
      try {
        await api.patch(`/api/agendamentos/${a.id}/presente`, { presente: alvo.checked });
        a.presente = alvo.checked ? 1 : 0;
      } catch (err) { erro(err); alvo.checked = !alvo.checked; }
    }
  });
}
