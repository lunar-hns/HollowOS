/** Formulários da Vida: campos, modal de criar/editar e apagar com desfazer. */
import { saveState } from '../state.js';
import { esc, toast, toastUndo, uid } from '../utils.js';
import { closeModal, openModal } from '../ui.js';
import { haptic } from '../services/permissions.js';

export const byId = (id) => document.getElementById(id);
export const val = (id) => byId(id)?.value.trim() || '';
export const num = (id) => Math.max(0, Number(String(val(id)).replace(',', '.')) || 0);

export const addBtn = (action, label) => `<button type="button" class="btn btn-sm btn-primary" data-action="${action}">+ ${label}</button>`;

export const empty = (title, text, action = '', label = '') => `
  <div class="empty-state-box">
    <div class="empty-state-title">${title}</div>
    <div class="tiny muted">${text}</div>
    ${action ? `<button type="button" class="btn btn-sm btn-primary mt-2" data-action="${action}">+ ${label}</button>` : ''}
  </div>`;

export const field = (label, control, last = false) => `<div class="field${last ? ' mb-0' : ''}"><label class="label">${label}</label>${control}</div>`;
export const input = (id, value = '', attrs = '') => `<input class="input" id="${id}" value="${esc(value ?? '')}" ${attrs}>`;
export const select = (id, options, current) => `<select class="select" id="${id}">${options.map((o) => `<option ${o === current ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;

/** Modal de formulário: `read()` devolve os dados ou uma mensagem de erro (texto). */
export function openForm({ title, body, list, item, make, read, render, done }) {
  openModal(title, body, `
    ${item ? '<button type="button" class="btn btn-ghost" id="vg-del">Apagar</button>' : ''}
    <button type="button" class="btn btn-primary" id="vg-save">Salvar</button>`);
  byId('vg-save').onclick = () => {
    const data = read();
    if (typeof data === 'string') return toast(data, 'amber');
    if (item) Object.assign(item, data);
    else list.unshift({ id: uid('vg'), ...make, ...data });
    haptic('success');
    saveState();
    closeModal();
    render();
    if (done) toast(done, 'emerald');
  };
  const del = byId('vg-del');
  if (del) del.onclick = () => { closeModal(); removeWithUndo(list, item, render); };
}

export function removeWithUndo(list, item, render) {
  const idx = list.indexOf(item);
  if (idx < 0) return;
  list.splice(idx, 1);
  haptic('warning');
  saveState();
  render();
  toastUndo(`"${item.title || item.name || item.label}" apagado`, () => {
    list.splice(Math.min(idx, list.length), 0, item);
    saveState();
    render();
  });
}
