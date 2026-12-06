// Atendimentos e Histórico: página SOMENTE de consulta, organizada por dia (slides com setas).
import { api } from '../api.js';
import { esc, icon, badge, fmtMoney, erro, vazio, hoje } from '../ui.js';
import { cabecalhoDia, novaData, animar } from '../diaSlide.js';
import { tipoBadge } from '../ui.js';

let root;
let dataSel = hoje();

export async function render(el) {
  root = el;
  dataSel = hoje();
  root.innerHTML = `
    <div class="page-head"><div><h1>Atendimentos e Histórico</h1>
      <p class="muted">Consulta dos atendimentos de cada dia, com os serviços e valores. Use as setas para navegar.</p></div></div>
    <section class="panel" id="conteudo"></section>`;
  root.onclick = tratar;
  root.onchange = tratar;
  await carregar();
}

export function destroy() { /* nada a limpar */ }

function tratar(e) {
  const nova = novaData(e, dataSel, { max: hoje() });
  if (!nova) return;
  const dir = nova > dataSel ? 1 : nova < dataSel ? -1 : 0;
  dataSel = nova;
  carregar(dir);
}

async function carregar(direcao = 0) {
  const box = root.querySelector('#conteudo');
  try {
    const rows = await api.get('/api/atendimentos', { data: dataSel });
    const comuns = rows.filter((r) => r.tipo === 'comum');
    const totalComuns = comuns.reduce((s, r) => s + (Number(r.preco) || 0), 0);
    box.innerHTML = `${cabecalhoDia(dataSel, { max: hoje() })}
      <div class="slide-area" id="slide">
        <div class="chips">
          <span class="badge b-info">${rows.length} atendimento${rows.length === 1 ? '' : 's'}</span>
          <span class="badge b-neutral">Comuns: ${comuns.length} · ${fmtMoney(totalComuns)}</span>
          <span class="badge b-pacote">Pacotes: ${rows.length - comuns.length}</span>
        </div>
        ${rows.length ? `<div class="pet-list">${rows.map((r) => `<div class="pet-card ro st-${r.status}">
          <div class="pet-avatar">${icon('paw', 22)}</div>
          <div>
            <div class="pet-nome">${esc(r.pet_nome || 'Pet não informado')} ${tipoBadge(r)}</div>
            <div class="pet-meta">Raça: ${esc(r.raca || 'não informada')}</div>
            <div class="pet-meta">Cliente: ${esc(r.cliente_nome || 'não informado')}</div>
            <div class="pet-meta">${esc(r.servicos || 'Serviços não informados')} · ${r.tipo === 'pacote' ? '<span class="muted">incluído no pacote</span>' : (r.preco != null ? `<strong>${fmtMoney(r.preco)}</strong>` : '<span class="muted">preço não informado</span>')}</div>
          </div>
          <div class="pet-side">${badge(r.status)}</div></div>`).join('')}</div>` : vazio('Nenhum atendimento registrado neste dia.', 'clipboard')}
      </div>`;
    animar(box.querySelector('#slide'), direcao);
  } catch (e) { erro(e); }
}
