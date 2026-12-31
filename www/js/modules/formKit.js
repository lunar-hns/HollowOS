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

/**
 * Sugestões tocáveis para o campo `id`: 'texto' ou [valor, 'rótulo'].
 * `add: true` soma uma linha à caixa de texto; sem ele, o toque troca o valor (tocar de novo limpa).
 * `value`: o que já está no campo, para formulários fora de `openForm`.
 */
export const suggest = (id, options, { add = false, value: current = '' } = {}) => `
  <div class="fk-sug" role="group" aria-label="Sugestões">${options.map((o) => {
    const [value, label] = Array.isArray(o) ? o : [o, o];
    const on = add ? String(current).split('\n').includes(value) : !!current && current === value;
    return `<button type="button" class="fk-chip ${on ? 'on' : ''}" aria-pressed="${on}" data-fill="${id}" data-value="${esc(value)}" ${add ? 'data-add="1"' : ''}>${esc(label)}</button>`;
  }).join('')}</div>`;

/** Linha única para o que ainda está vazio. `open` = id de um bloco com a classe `fk-off`; `action` = data-action. */
export const adds = (items) => (items.length ? `
  <div class="fk-adds">${items.map((i) => (i.html || `<button type="button" class="fk-chip" ${i.open ? `data-reveal="${esc(i.open)}"` : `data-action="${i.action}"`}>+ ${i.label}</button>`)).join('')}</div>` : '');

function paintSuggestions(id) {
  const el = byId(id);
  if (!el) return;
  document.querySelectorAll('[data-fill]').forEach((b) => {
    if (b.dataset.fill !== id) return;
    const on = b.dataset.add ? el.value.split('\n').some((l) => l.trim() === b.dataset.value) : el.value === b.dataset.value;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

function tapSuggestion(btn) {
  const el = byId(btn.dataset.fill);
  if (!el) return;
  const { value } = btn.dataset;
  if (btn.dataset.add) {
    const lines = el.value.split('\n').map((l) => l.trim()).filter(Boolean);
    el.value = (lines.includes(value) ? lines.filter((l) => l !== value) : [...lines, value]).join('\n');
  } else el.value = el.value === value ? '' : value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  haptic('light');
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const fill = e.target.closest?.('[data-fill]');
    if (fill) return tapSuggestion(fill);
    const box = byId(e.target.closest?.('[data-reveal]')?.dataset.reveal);
    if (!box) return;
    box.open = !box.open;
    if (box.open) {
      box.querySelector('input:not([type="file"])')?.focus({ preventScroll: true });
      box.scrollIntoView({ block: 'nearest' });
    }
  });
  document.addEventListener('input', (e) => { if (e.target?.id) paintSuggestions(e.target.id); });
}

/** Modal de formulário: `read()` devolve os dados ou uma mensagem de erro (texto). */
export function openForm({ title, body, list, item, make, read, render, done, onDelete = null }) {
  openModal(title, body, `
    ${item ? '<button type="button" class="btn btn-ghost danger" id="vg-del">Apagar</button>' : ''}
    <button type="button" class="btn btn-primary" id="vg-save">Salvar</button>`);
  new Set([...document.querySelectorAll('[data-fill]')].map((b) => b.dataset.fill)).forEach(paintSuggestions);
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
  if (del) {
    del.onclick = () => {
      closeModal();
      const onUndo = onDelete ? onDelete(item) : null;
      removeWithUndo(list, item, render, typeof onUndo === 'function' ? onUndo : null);
    };
  }
}

export function removeWithUndo(list, item, render, onUndo = null) {
  const idx = list.indexOf(item);
  if (idx < 0) return;
  list.splice(idx, 1);
  haptic('warning');
  saveState();
  render();
  toastUndo(`"${item.title || item.name || item.label}" apagado`, () => {
    list.splice(Math.min(idx, list.length), 0, item);
    if (typeof onUndo === 'function') onUndo(item);
    saveState();
    render();
  });
}
