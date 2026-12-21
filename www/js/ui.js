import { esc } from './utils.js';

let activeCleanup = null;

/* -------------------- MODAL REUTILIZÁVEL (ZERO alert/confirm) -------------------- */
export function openModal(title, bodyHtml, footHtml = '', options = {}) {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  const backdrop = document.getElementById('modal-backdrop');
  const box = document.getElementById('modal-box');

  box.innerHTML = `
    <div class="modal-head">
      <div class="modal-title">${esc(title)}</div>
      <button type="button" class="btn btn-icon" data-action="close-modal" aria-label="Fechar modal">✕</button>
    </div>
    <div id="modal-body">${bodyHtml}</div>
    ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
  `;

  activeCleanup = typeof options.onClose === 'function' ? options.onClose : null;
  backdrop.classList.remove('hidden');
  backdrop.setAttribute('aria-label', title);

  const firstInput = box.querySelector('input:not([type="hidden"]), textarea, select');
  if (firstInput) setTimeout(() => firstInput.focus(), 40);
}

export function closeModal() {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }
  const backdrop = document.getElementById('modal-backdrop');
  if (backdrop) backdrop.classList.add('hidden');
}

export function isModalOpen() {
  const backdrop = document.getElementById('modal-backdrop');
  return !!backdrop && !backdrop.classList.contains('hidden');
}

export function confirmModal(title, message, onConfirm) {
  openModal(
    title,
    `<p class="small muted">${esc(message)}</p>`,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-rose" id="modal-confirm-yes">Confirmar</button>
    `
  );

  const btn = document.getElementById('modal-confirm-yes');
  if (btn) {
    btn.onclick = () => {
      closeModal();
      onConfirm();
    };
  }
}
