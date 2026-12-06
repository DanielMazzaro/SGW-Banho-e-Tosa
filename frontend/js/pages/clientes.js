import { api } from '../api.js';
import {
  esc, icon, fmtPhone, fmtDate, mascaraTelefone, abrirModal, confirmar, toast, erro,
  excluirRegistro, searchBox, buscarClientes, itemCliente, lerForm, vazio, debounce,
} from '../ui.js';

let root;
let aba = 'clientes';
let busca = '';
let selecionado = null; // id do cliente aberto
const rotuloPorte = { pequeno: 'Pequeno', medio: 'Médio', grande: 'Grande', gigante: 'Gigante' };
const rotuloSexo = { macho: 'Macho', femea: 'Fêmea' };

export async function render(el, params) {
  root = el;
  aba = 'clientes'; busca = ''; selecionado = null;
  root.innerHTML = `
    <div class="page-head"><div><h1>Clientes e Pets</h1>
      <p class="muted">Cadastre tutores e seus animais. Pets sem tutor identificado ficam no cadastro "Desconhecido".</p></div>
      <div class="actions">
        <button class="btn" data-act="novo-pet">${icon('paw', 16)} Novo pet</button>
        <button class="btn btn-primary" data-act="novo-cliente">${icon('plus', 16)} Novo cliente</button>
      </div></div>
    <div class="split">
      <section class="panel">
        <div class="tabs"><button data-aba="clientes" class="active">Clientes</button><button data-aba="pets">Pets</button></div>
        <div class="input-icon" style="margin-bottom:.75rem">${icon('search', 16)}<input id="busca" type="search" placeholder="Pesquisar pelo nome…" autocomplete="off"></div>
        <div id="lista"></div>
      </section>
      <section class="panel" id="detalhe">${vazio('Selecione um cliente para ver os dados e os pets vinculados.', 'users')}</section>
    </div>`;

  root.onclick = tratarClique;
  root.querySelector('#busca').addEventListener('input', debounce((e) => { busca = e.target.value.trim(); carregarLista(); }, 250));
  await carregarLista();
  if (params && params.cliente) abrirCliente(Number(params.cliente));
}

async function carregarLista() {
  const box = root.querySelector('#lista');
  try {
    if (aba === 'clientes') {
      const rows = await api.get('/api/clientes', { q: busca, inativos: 1, limit: 300 });
      box.innerHTML = rows.length
        ? `<ul class="list">${rows.map((c) => `<li data-cliente="${c.id}" class="${c.id === selecionado ? 'sel' : ''} ${c.ativo ? '' : 'inativo'}">
            <span><strong>${esc(c.nome)}</strong>${c.ativo ? '' : ' <span class="badge b-neutral">Inativo</span>'}<br>
            <span class="muted small">${esc(fmtPhone(c.telefone)) || 'Sem telefone'}</span></span>
            <span class="badge b-info" title="Pets ativos">${icon('paw', 12)} ${c.total_pets}</span></li>`).join('')}</ul>`
        : vazio('Nenhum cliente encontrado.', 'users');
    } else {
      const rows = await api.get('/api/pets', { q: busca, ativo: 'todos', limit: 300 });
      box.innerHTML = rows.length
        ? `<ul class="list">${rows.map((p) => `<li data-pet="${p.id}" class="${p.ativo ? '' : 'inativo'}">
            <span><strong>${esc(p.nome)}</strong>${p.ativo ? '' : ' <span class="badge b-neutral">Inativo</span>'}<br>
            <span class="muted small">${esc([p.especie, p.raca].filter(Boolean).join(' · ') || 'Espécie não informada')} · Tutor: ${esc(p.tutor_nome)}</span></span></li>`).join('')}</ul>`
        : vazio('Nenhum pet encontrado.');
    }
  } catch (e) { erro(e); }
}

async function tratarClique(e) {
  const t = e.target;
  const aba_ = t.closest('[data-aba]');
  if (aba_) {
    aba = aba_.dataset.aba;
    root.querySelectorAll('[data-aba]').forEach((b) => b.classList.toggle('active', b === aba_));
    return carregarLista();
  }
  const li = t.closest('li[data-cliente]');
  if (li) return abrirCliente(Number(li.dataset.cliente));
  const lp = t.closest('li[data-pet]');
  if (lp) return abrirPet(Number(lp.dataset.pet));
  const act = t.closest('[data-act]');
  if (!act) return;
  const id = Number(act.dataset.id);
  switch (act.dataset.act) {
    case 'novo-cliente': return formCliente();
    case 'novo-pet': return formPet(null, selecionado);
    case 'editar-cliente': return formCliente(id);
    case 'excluir-cliente': return excluirCliente(id, act.dataset.nome);
    case 'ativar-cliente': return alternarAtivo('clientes', id, true);
    case 'pet-do-cliente': return formPet(null, id);
    case 'abrir-pet': return abrirPet(id);
    default:
  }
}

/* ---------- Cliente ---------- */
async function abrirCliente(id) {
  selecionado = id;
  root.querySelectorAll('li[data-cliente]').forEach((li) => li.classList.toggle('sel', Number(li.dataset.cliente) === id));
  const box = root.querySelector('#detalhe');
  try {
    const c = await api.get(`/api/clientes/${id}`);
    box.innerHTML = `
      <div class="panel-head"><h2>${esc(c.nome)} ${c.especial ? '<span class="badge b-neutral">Cadastro especial</span>' : ''}${c.ativo ? '' : ' <span class="badge b-neutral">Inativo</span>'}</h2>
        <div class="actions">
          <button class="btn btn-sm" data-act="editar-cliente" data-id="${c.id}">${icon('edit', 14)} Editar</button>
          ${c.especial ? '' : c.ativo
            ? `<button class="btn btn-sm btn-danger" data-act="excluir-cliente" data-id="${c.id}" data-nome="${esc(c.nome)}">${icon('trash', 14)} Excluir</button>`
            : `<button class="btn btn-sm" data-act="ativar-cliente" data-id="${c.id}">${icon('undo', 14)} Reativar</button>`}
        </div></div>
      <dl class="kv">
        <dt>Telefone</dt><dd>${esc(fmtPhone(c.telefone)) || '—'}</dd>
        <dt>Endereço</dt><dd>${esc(c.endereco) || '—'}</dd>
        <dt>Observações</dt><dd>${esc(c.observacoes) || '—'}</dd>
      </dl>
      <div class="panel-head" style="margin-top:1.25rem"><h2>Pets vinculados (${c.pets.length})</h2>
        <button class="btn btn-sm btn-primary" data-act="pet-do-cliente" data-id="${c.id}">${icon('plus', 14)} Adicionar pet</button></div>
      ${c.pets.length ? `<div class="table-wrap"><table><thead><tr><th>Pet</th><th>Espécie / raça</th><th>Porte</th><th>Atendimentos</th><th></th></tr></thead><tbody>
        ${c.pets.map((p) => `<tr class="${p.ativo ? '' : 'faded'}"><td><strong>${esc(p.nome)}</strong>${p.ativo ? '' : ' <span class="badge b-neutral">Inativo</span>'}</td>
          <td>${esc([p.especie, p.raca].filter(Boolean).join(' · ')) || '—'}</td><td>${esc(rotuloPorte[p.porte] || '—')}</td>
          <td>${p.total_atendimentos}</td>
          <td class="right"><button class="btn btn-sm" data-act="abrir-pet" data-id="${p.id}">${icon('eye', 14)} Abrir</button></td></tr>`).join('')}
        </tbody></table></div>` : vazio('Este cliente ainda não possui pets cadastrados.')}`;
  } catch (err) { erro(err); }
}

function formCliente(id = null) {
  const abrir = (c) => {
    const m = abrirModal(c ? 'Editar cliente' : 'Novo cliente', `
      <form class="form-grid" autocomplete="off">
        <div class="field span2"><label>Nome completo *</label><input name="nome" required maxlength="150" value="${esc(c ? c.nome : '')}" ${c && c.especial ? 'readonly' : ''}></div>
        <div class="field"><label>Telefone</label><input name="telefone" inputmode="tel" placeholder="(00) 00000-0000" value="${esc(fmtPhone(c && c.telefone))}"></div>
        <div class="field"><label>Endereço</label><input name="endereco" maxlength="255" value="${esc(c ? c.endereco : '')}"></div>
        <div class="field span2"><label>Observações</label><textarea name="observacoes" rows="3">${esc(c ? c.observacoes : '')}</textarea></div>
        <div class="modal-actions span2"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn btn-primary">Salvar</button></div>
      </form>`);
    mascaraTelefone(m.el.querySelector('[name=telefone]'));
    m.el.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = ev.submitter; btn.disabled = true;
      try {
        const body = lerForm(ev.target);
        const salvo = c ? await api.put(`/api/clientes/${c.id}`, body) : await api.post('/api/clientes', body);
        toast(c ? 'Cliente atualizado.' : 'Cliente cadastrado.');
        m.fechar();
        await carregarLista();
        abrirCliente(salvo.id);
      } catch (err) { erro(err); btn.disabled = false; }
    });
  };
  if (id) api.get(`/api/clientes/${id}`).then(abrir).catch(erro); else abrir(null);
}

async function excluirCliente(id, nome) {
  if (await excluirRegistro({ tipo: 'cliente', nome, url: `/api/clientes/${id}`, ativoUrl: `/api/clientes/${id}/ativo` })) {
    selecionado = null;
    root.querySelector('#detalhe').innerHTML = vazio('Selecione um cliente para ver os dados e os pets vinculados.', 'users');
    carregarLista();
  }
}

async function alternarAtivo(recurso, id, ativo) {
  try {
    await api.patch(`/api/${recurso}/${id}/ativo`, { ativo });
    toast(ativo ? 'Cadastro reativado.' : 'Cadastro desativado.');
    await carregarLista();
    if (recurso === 'clientes') abrirCliente(id);
  } catch (e) { erro(e); }
}

/* ---------- Pet ---------- */
async function abrirPet(id) {
  try {
    const p = await api.get(`/api/pets/${id}`);
    const m = abrirModal(`Pet: ${p.nome}`, `
      <dl class="kv">
        <dt>Tutor</dt><dd>${p.tutor_desconhecido ? '<span class="badge b-neutral">Desconhecido (tutor não identificado)</span>' : esc(p.tutor_nome)}</dd>
        <dt>Espécie / raça</dt><dd>${esc([p.especie, p.raca].filter(Boolean).join(' · ')) || '—'}</dd>
        <dt>Sexo</dt><dd>${esc(rotuloSexo[p.sexo] || '—')}</dd>
        <dt>Nascimento / idade</dt><dd>${p.data_nascimento ? fmtDate(p.data_nascimento) : ''}${p.data_nascimento && p.idade_aproximada ? ' · ' : ''}${esc(p.idade_aproximada || '')}${!p.data_nascimento && !p.idade_aproximada ? '—' : ''}</dd>
        <dt>Porte</dt><dd>${esc(rotuloPorte[p.porte] || '—')}</dd>
        <dt>Informações adicionais</dt><dd>${esc(p.informacoes_adicionais) || '—'}</dd>
        <dt>Observações importantes</dt><dd>${esc(p.observacoes) || '—'}</dd>
        <dt>Atendimentos concluídos</dt><dd>${p.total_atendimentos}${p.ultimo_atendimento ? ` (último em ${fmtDate(p.ultimo_atendimento)})` : ''}</dd>
        <dt>Situação</dt><dd>${p.ativo ? 'Ativo' : 'Inativo'}</dd>
      </dl>
      <div class="modal-actions">
        <button class="btn btn-danger" data-x="excluir">${icon('trash', 15)} Excluir</button>
        ${p.ativo ? '' : `<button class="btn" data-x="reativar">${icon('undo', 15)} Reativar</button>`}
        <a class="btn" href="#/atendimentos?pet=${p.id}" data-fechar>${icon('history', 15)} Histórico</a>
        <button class="btn" data-x="tutor">${icon('users', 15)} Ver tutor</button>
        <button class="btn btn-primary" data-x="editar">${icon('edit', 15)} Editar</button>
      </div>`);
    m.el.addEventListener('click', async (ev) => {
      const x = ev.target.closest('[data-x]');
      if (!x) return;
      if (x.dataset.x === 'editar') { m.fechar(); formPet(p); }
      if (x.dataset.x === 'tutor') { m.fechar(); aba = 'clientes'; root.querySelector('[data-aba=clientes]').click(); abrirCliente(p.tutor_id); }
      if (x.dataset.x === 'reativar') { await alternarAtivo('pets', p.id, true); m.fechar(); }
      if (x.dataset.x === 'excluir') {
        if (await excluirRegistro({ tipo: 'pet', nome: p.nome, url: `/api/pets/${p.id}`, ativoUrl: `/api/pets/${p.id}/ativo` })) {
          m.fechar(); await carregarLista(); if (selecionado) abrirCliente(selecionado);
        }
      }
    });
  } catch (e) { erro(e); }
}

// pet = objeto (edição) | null (novo); clienteId = tutor sugerido em novo cadastro
async function formPet(pet, clienteId = null) {
  let tutor = null; // null => "Desconhecido"
  try {
    if (pet) tutor = { id: pet.tutor_id, nome: pet.tutor_nome, especial: pet.tutor_desconhecido };
    else if (clienteId) {
      const c = await api.get(`/api/clientes/${clienteId}`);
      tutor = { id: c.id, nome: c.nome, especial: c.especial };
    }
  } catch (e) { return erro(e); }

  const sel = (valor, atual) => (valor === atual ? 'selected' : '');
  const m = abrirModal(pet ? 'Editar pet' : 'Novo pet', `
    <form class="form-grid" autocomplete="off">
      <div class="field span2"><label>Tutor</label><div id="tutor-sel"></div><div id="tutor-busca" style="margin-top:.4rem"></div></div>
      <div class="field"><label>Nome do pet *</label><input name="nome" required maxlength="100" value="${esc(pet ? pet.nome : '')}"></div>
      <div class="field"><label>Espécie</label>
        <input name="especie" list="lista-especies" maxlength="50" value="${esc(pet ? pet.especie : '')}">
        <datalist id="lista-especies"><option value="Cachorro"><option value="Gato"><option value="Outro"></datalist></div>
      <div class="field"><label>Raça</label><input name="raca" maxlength="80" value="${esc(pet ? pet.raca : '')}"></div>
      <div class="field"><label>Sexo</label><select name="sexo"><option value="">Não informado</option>
        <option value="macho" ${sel('macho', pet && pet.sexo)}>Macho</option><option value="femea" ${sel('femea', pet && pet.sexo)}>Fêmea</option></select></div>
      <div class="field"><label>Data de nascimento</label><input type="date" name="data_nascimento" value="${esc(pet ? pet.data_nascimento : '')}"></div>
      <div class="field"><label>Idade aproximada</label><input name="idade_aproximada" maxlength="40" placeholder="ex.: 3 anos" value="${esc(pet ? pet.idade_aproximada : '')}"></div>
      <div class="field"><label>Porte</label><select name="porte"><option value="">Não informado</option>
        ${Object.entries(rotuloPorte).map(([k, v]) => `<option value="${k}" ${sel(k, pet && pet.porte)}>${v}</option>`).join('')}</select></div>
      <div class="field span2"><label>Informações adicionais</label><textarea name="informacoes_adicionais" rows="2">${esc(pet ? pet.informacoes_adicionais : '')}</textarea></div>
      <div class="field span2"><label>Observações importantes</label><textarea name="observacoes" rows="2" placeholder="alergias, comportamento, cuidados…">${esc(pet ? pet.observacoes : '')}</textarea></div>
      <div class="modal-actions span2"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn btn-primary">Salvar</button></div>
    </form>`, { tamanho: 'lg' });

  const mostrarTutor = () => {
    m.el.querySelector('#tutor-sel').innerHTML = `<div class="chip-box"><span>${tutor
      ? `${esc(tutor.nome)}${tutor.especial ? ' <span class="badge b-neutral">Cadastro especial</span>' : ''}`
      : '<strong>Desconhecido</strong> <span class="muted small">— tutor não identificado</span>'}</span>
      ${tutor ? '<button type="button" class="btn btn-sm" data-x="desconhecido">Tutor desconhecido</button>' : ''}</div>`;
  };
  mostrarTutor();
  const caixa = searchBox({
    placeholder: 'Buscar outro tutor já cadastrado…', buscar: buscarClientes(), item: itemCliente,
    aoSelecionar: (c) => { tutor = { id: c.id, nome: c.nome, especial: c.especial }; mostrarTutor(); },
  });
  m.el.querySelector('#tutor-busca').appendChild(caixa.el);
  m.el.querySelector('#tutor-sel').addEventListener('click', (ev) => {
    if (ev.target.closest('[data-x=desconhecido]')) { tutor = null; mostrarTutor(); }
  });

  m.el.querySelector('form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = ev.submitter; btn.disabled = true;
    try {
      const body = { ...lerForm(ev.target), cliente_id: tutor ? tutor.id : null };
      const salvo = pet ? await api.put(`/api/pets/${pet.id}`, body) : await api.post('/api/pets', body);
      toast(pet ? 'Pet atualizado.' : 'Pet cadastrado.');
      m.fechar();
      await carregarLista();
      abrirCliente(salvo.tutor_id);
    } catch (err) { erro(err); btn.disabled = false; }
  });
}
