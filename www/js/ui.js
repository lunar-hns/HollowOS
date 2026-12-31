import { logError } from './services/logger.js';
import { esc, toast, toastUndo } from './utils.js';
import { icon } from './icons.js';
import { haptic } from './services/permissions.js';
import { playSfx } from './services/sound.js';

let activeCleanup = null;
let currentModalTitle = '';

/**
 * Arrastar para baixo fecha a folha (celular). `bodySel` é a parte que rola: só vale quando ela está no topo.
 * `onClose` esconde a folha; o CSS termina a descida a partir de onde o dedo soltou (--sheet-from).
 * Devolve a função que desliga tudo.
 */
function attachSheetDrag(backdrop, box, bodySel, onClose) {
  let startY = 0;
  let startTime = 0;
  let currentDy = 0;
  let dragging = false;

  const reset = () => {
    box.style.transform = '';
    box.style.transition = '';
    box.style.animation = '';
    backdrop.style.backgroundColor = '';
  };

  const onStart = (e) => {
    if (window.innerWidth > 720 || e.touches.length !== 1) return;
    const target = e.target;
    const onHandleOrHead = !!target.closest('.sheet-handle-wrap, .modal-head, .picker-head');
    const bodyEl = box.querySelector(bodySel);
    if (!onHandleOrHead && bodyEl && bodyEl.scrollTop > 0) return;
    if (target.closest('input, textarea, select, button')) return;

    startY = e.touches[0].clientY;
    startTime = Date.now();
    currentDy = 0;
    dragging = true;
    box.style.transition = 'none';
    box.style.animation = 'none'; // a animação de entrada seguraria o transform
  };

  const onMove = (e) => {
    if (!dragging || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startY;
    if (dy <= 0) {
      // Rolando o conteúdo para baixo: libera a rolagem normal
      if (currentDy === 0) dragging = false;
      currentDy = 0;
      box.style.transform = '';
      return;
    }
    currentDy = dy;
    box.style.transform = `translate3d(0, ${dy}px, 0)`;
    backdrop.style.backgroundColor = `rgba(5, 5, 8, ${(0.82 * (1 - Math.min(1, dy / 280) * 0.7)).toFixed(3)})`;
  };

  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    const velocity = currentDy / Math.max(1, Date.now() - startTime); // px/ms
    if (currentDy >= 88 || (currentDy >= 36 && velocity > 0.52)) {
      const from = currentDy;
      const dimmed = backdrop.style.backgroundColor;
      reset();
      box.style.setProperty('--sheet-from', `${from}px`);
      haptic('light');
      onClose();
      // O fundo sai a partir do tom em que o dedo soltou (sem voltar a escurecer antes de sumir).
      backdrop.style.backgroundColor = dimmed;
      setTimeout(() => { backdrop.style.backgroundColor = ''; }, 320);
    } else {
      box.style.transition = 'transform var(--dur-slow) var(--ease-spring)';
      box.style.transform = '';
      backdrop.style.backgroundColor = '';
    }
    currentDy = 0;
  };

  box.style.removeProperty('--sheet-from');
  box.addEventListener('touchstart', onStart, { passive: true });
  box.addEventListener('touchmove', onMove, { passive: true });
  box.addEventListener('touchend', onEnd, { passive: true });
  box.addEventListener('touchcancel', onEnd, { passive: true });

  return () => {
    box.removeEventListener('touchstart', onStart);
    box.removeEventListener('touchmove', onMove);
    box.removeEventListener('touchend', onEnd);
    box.removeEventListener('touchcancel', onEnd);
    reset();
  };
}

let modalDragOff = null;
let pickerDragOff = null;
function dragModal(backdrop, box) {
  modalDragOff?.();
  modalDragOff = attachSheetDrag(backdrop, box, '#modal-body', dismissModal);
}
function dragPicker(backdrop, sheet) {
  pickerDragOff?.();
  pickerDragOff = attachSheetDrag(backdrop, sheet, '.picker-list', closePickerSheet);
}

/* -------------------- FECHOU SEM QUERER -------------------- */
const TYPED = 'textarea, input:not([type]), input[type="text"], input[type="number"], input[type="url"], input[type="tel"], input[type="email"]';
let typedFields = new Set();
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('input', (e) => {
  if (e.isTrusted && e.target?.matches?.(TYPED) && e.target.closest('#modal-box')) typedFields.add(e.target);
}, true);

/**
 * Fechar tocando fora, arrastando ou com Voltar. Se havia algo escrito num formulário, oferece trazer de volta
 * a mesma janela, com tudo como estava. O X, "Cancelar" e salvar usam closeModal() e não perguntam nada.
 */
export function dismissModal() {
  const backdrop = document.getElementById('modal-backdrop');
  const box = document.getElementById('modal-box');
  if (!backdrop || !box || backdrop.classList.contains('hidden')) return;
  const typed = [...typedFields].some((el) => box.contains(el) && el.value.trim());
  const keep = typed && !activeCleanup && box.querySelector('.modal-foot .btn-primary');
  const nodes = [...box.childNodes];
  const title = currentModalTitle;
  closeModal();
  if (!keep) return;
  toastUndo('Fechou sem salvar.', () => {
    if (isModalOpen()) closeModal();
    box.replaceChildren(...nodes);
    showModal(backdrop, box, title);
    typedFields = new Set(box.querySelectorAll(TYPED));
  }, '', 'Voltar a escrever');
}

/* -------------------- O ANDROID FECHOU O APP NO MEIO DE UM FORMULÁRIO --------------------
 * Ao sair do app com algo escrito e não salvo, o texto fica guardado; voltar ou fechar a janela o descarta.
 * Se o app foi encerrado, a mesma janela (mesmo título e mesmos valores de origem) abre com o texto de volta.
 */
const DRAFT_KEY = 'hollowos_form_draft_v1';
const DRAFT_MAX_MS = 12 * 3600 * 1000;
let draft = readDraft();

function readDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    return d?.title && Array.isArray(d.fields) && Date.now() - d.at < DRAFT_MAX_MS ? d : null;
  } catch (err) { return null; }
}

function dropDraft() {
  draft = null;
  try { localStorage.removeItem(DRAFT_KEY); } catch (err) { logError('ui.js:draft', err); }
}

/** Título da janela que ficou pela metade, ou ''. */
export const formDraftTitle = () => draft?.title || '';

const typedInputs = (box) => [...box.querySelectorAll(TYPED)].filter((el) => el.id);

function keepDraft() {
  const box = document.getElementById('modal-box');
  if (!box || !isModalOpen() || !box.querySelector('.modal-foot .btn-primary')) return;
  const fields = typedInputs(box).map((el) => ({ id: el.id, from: el.defaultValue, value: el.value }));
  if (!fields.some((f) => f.value !== f.from && f.value.trim())) return;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: currentModalTitle, at: Date.now(), fields })); } catch (err) { logError('ui.js:draft', err); }
}

function bringDraftBack(box, title) {
  if (draft?.title !== title) return;
  const els = typedInputs(box);
  const same = els.length === draft.fields.length && draft.fields.every((f, i) => els[i].id === f.id && els[i].defaultValue === f.from);
  if (!same) return;
  draft.fields.forEach((f, i) => {
    if (els[i].value === f.value) return;
    els[i].value = f.value;
    els[i].dispatchEvent(new Event('input', { bubbles: true }));
    typedFields.add(els[i]);
  });
  dropDraft();
  toast('Aqui está o que você estava escrevendo.', '');
}

if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') keepDraft();
  else if (isModalOpen()) dropDraft();
});

/* -------------------- MODAL & BOTTOM SHEET REUTILIZÁVEL (PRESERVA SCROLL EM ATUALIZAÇÕES) -------------------- */
/* -------------------- ACESSIBILIDADE DO MODAL --------------------
 * Ao abrir: guarda quem abriu, deixa o fundo inerte (Tab e leitor de tela não saem do modal)
 * e move o foco para dentro. Ao fechar: devolve o foco para quem abriu.
 */
const INERT_WHEN_MODAL = ['.topbar', '#desktop-nav', '#app-main', '.app-footer', '#mobile-nav', '#app-fab', '#music-mini-bar', '.skip-link'];
let modalOpener = null;

function setBackgroundInert(on) {
  INERT_WHEN_MODAL.forEach((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    if (on) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  });
}

function focusIntoModal(box, preferInput) {
  const target = (preferInput && box.querySelector('input:not([type="hidden"]):not([type="file"]), textarea, select'))
    || box.querySelector('.modal-title');
  // Quem já tocou em outro campo não perde o foco (e o texto) para o primeiro.
  if (target) setTimeout(() => {
    const cur = document.activeElement;
    if (!(cur && box.contains(cur) && cur.matches('input, select, textarea'))) target.focus({ preventScroll: true });
  }, 60);
}

/** Mantém o Tab circulando dentro do modal (fallback para navegadores sem `inert`). */
function trapTabKey(ev) {
  if (ev.key !== 'Tab') return;
  const box = document.getElementById('modal-box');
  const backdrop = document.getElementById('modal-backdrop');
  if (!box || !backdrop || backdrop.classList.contains('hidden')) return;
  const focusables = [...box.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (!box.contains(document.activeElement)) {
    ev.preventDefault();
    first.focus();
  } else if (ev.shiftKey && document.activeElement === first) {
    ev.preventDefault();
    last.focus();
  } else if (!ev.shiftKey && document.activeElement === last) {
    ev.preventDefault();
    first.focus();
  }
}
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('keydown', trapTabKey);

let openingTimer = 0;
/** Durante a abertura, listas com [data-stagger] dentro do modal entram escalonadas (css/motion.css). */
function markOpening(box) {
  clearTimeout(openingTimer);
  box.classList.add('is-opening');
  openingTimer = setTimeout(() => box.classList.remove('is-opening'), 760);
}

function showModal(backdrop, box, title, alreadyOpen = false) {
  currentModalTitle = title;
  if (!alreadyOpen) markOpening(box);
  backdrop.removeAttribute('aria-label');
  backdrop.setAttribute('aria-labelledby', 'modal-title');
  backdrop.classList.remove('hidden');
  document.body.classList.add('modal-open');
  setBackgroundInert(true);
  if (!alreadyOpen) playSfx('panel_open');
  dragModal(backdrop, box);
}

export function openModal(title, bodyHtml, footHtml = '', options = {}) {
  const backdrop = document.getElementById('modal-backdrop');
  const box = document.getElementById('modal-box');
  if (!backdrop || !box) return;

  const alreadyOpen = !backdrop.classList.contains('hidden');
  const existingBody = box.querySelector('#modal-body');
  const isSameModalUpdate =
    alreadyOpen &&
    !!existingBody &&
    options.preserveScroll !== false &&
    (options.preserveScroll === true || currentModalTitle === title);

  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  activeCleanup = typeof options.onClose === 'function' ? options.onClose : null;
  currentModalTitle = title;


  // Atualização in-place do mesmo modal: preserva scrollTop (mobile #modal-body e desktop .modal-box)
  if (isSameModalUpdate) {
    const prevBodyScroll = existingBody.scrollTop;
    const prevBoxScroll = box.scrollTop;
    const titleEl = box.querySelector('.modal-title');
    if (titleEl) titleEl.textContent = title;

    existingBody.innerHTML = bodyHtml;

    const existingFoot = box.querySelector('.modal-foot');
    if (footHtml) {
      if (existingFoot) {
        existingFoot.innerHTML = footHtml;
      } else {
        const footDiv = document.createElement('div');
        footDiv.className = 'modal-foot';
        footDiv.innerHTML = footHtml;
        box.appendChild(footDiv);
      }
    } else if (existingFoot) {
      existingFoot.remove();
    }

    existingBody.scrollTop = prevBodyScroll;
    box.scrollTop = prevBoxScroll;
    requestAnimationFrame(() => {
      const b = document.getElementById('modal-body');
      const bx = document.getElementById('modal-box');
      if (b) b.scrollTop = prevBodyScroll;
      if (bx) bx.scrollTop = prevBoxScroll;
    });
    return;
  }

  typedFields = new Set();

  if (!alreadyOpen) {
    const active = document.activeElement;
    modalOpener = active && active !== document.body && !box.contains(active) ? active : null;
  }

  box.innerHTML = `
    <div class="sheet-handle-wrap" aria-hidden="true"><span class="sheet-handle"></span></div>
    <div class="modal-head">
      <div class="modal-title" id="modal-title" tabindex="-1">${esc(title)}</div>
      <button type="button" class="btn btn-icon" data-action="close-modal" aria-label="Fechar">${icon('x', 16)}</button>
    </div>
    <div id="modal-body">${bodyHtml}</div>
    ${footHtml ? `<div class="modal-foot">${footHtml}</div>` : ''}
  `;

  showModal(backdrop, box, title, alreadyOpen);

  bringDraftBack(box, title);

  // Com noAutoFocus o foco vai para o título (não abre o teclado no celular, mas sai do fundo).
  focusIntoModal(box, !options.noAutoFocus);
}

export function openSheet(title, bodyHtml, footHtml = '', options = {}) {
  return openModal(title, bodyHtml, footHtml, { ...options, sheet: true });
}

export function closeModal() {
  modalDragOff?.();
  modalDragOff = null;
  currentModalTitle = '';
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }
  const backdrop = document.getElementById('modal-backdrop');
  const wasOpen = !!backdrop && !backdrop.classList.contains('hidden');
  if (backdrop) backdrop.classList.add('hidden');
  document.body.classList.remove('modal-open');
  setBackgroundInert(false);
  if (wasOpen) playSfx('panel_close');
  const opener = modalOpener;
  modalOpener = null;
  if (wasOpen && opener && document.body.contains(opener) && typeof opener.focus === 'function') {
    try { opener.focus({ preventScroll: true }); } catch (err) { logError('ui.js:closeModal', err); }
  }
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
    `,
    { noAutoFocus: true }
  );

  const btn = document.getElementById('modal-confirm-yes');
  if (btn) {
    btn.onclick = () => {
      closeModal();
      onConfirm();
    };
  }
}

/* -------------------- SELETOR INTERNO TEMÁTICO (SUBSTITUI <select> NATIVO FEIO) -------------------- */
let pickerBound = false;

export function closePickerSheet() {
  pickerDragOff?.();
  pickerDragOff = null;
  document.getElementById('picker-backdrop')?.classList.add('hidden');
}

export function isPickerOpen() {
  const backdrop = document.getElementById('picker-backdrop');
  return !!backdrop && !backdrop.classList.contains('hidden');
}

/**
 * Abre um Bottom Sheet temático interno para escolha de opções (segue 100% o tema/geometria/Glass).
 * items: [{ value, label, group?, meta?, disabled? }]
 */
export function openSelectSheet({ title = 'Escolher', items = [], selected = '', onSelect = () => {} } = {}) {
  const backdrop = document.getElementById('picker-backdrop');
  const sheet = document.getElementById('picker-sheet');
  if (!backdrop || !sheet) return;

  // Agrupa por group preservando ordem
  const groups = [];
  let curGroup = null;
  items.forEach((it) => {
    const gName = it.group || '';
    if (!curGroup || curGroup.name !== gName) {
      curGroup = { name: gName, list: [] };
      groups.push(curGroup);
    }
    curGroup.list.push(it);
  });

  sheet.innerHTML = `
    <div class="sheet-handle-wrap" aria-hidden="true"><span class="sheet-handle"></span></div>
    <div class="picker-head">
      <div class="modal-title">${esc(title)}</div>
      <button type="button" class="btn btn-icon" id="picker-close-btn" aria-label="Fechar">${icon('x', 16)}</button>
    </div>
    <div class="picker-list">
      ${groups.map((grp) => `
        ${grp.name ? `<div class="picker-group-lbl">${esc(grp.name)}</div>` : ''}
        ${grp.list.map((it, i) => {
          const active = String(it.value) === String(selected);
          return `
            <button
              type="button"
              class="picker-opt ${active ? 'active' : ''}"
              data-picker-val="${esc(it.value)}"
              ${it.disabled ? 'disabled' : ''}
            >
              <span class="picker-opt-lbl">${esc(it.label)}</span>
              ${it.meta ? `<span class="tiny mono dim">${esc(it.meta)}</span>` : ''}
              <span class="picker-opt-chk" aria-hidden="true">${active ? '✓' : ''}</span>
            </button>
          `;
        }).join('')}
      `).join('')}
    </div>
  `;

  backdrop.classList.remove('hidden');
  dragPicker(backdrop, sheet);

  const closeBtn = document.getElementById('picker-close-btn');
  if (closeBtn) closeBtn.onclick = () => closePickerSheet();

  sheet.querySelectorAll('.picker-opt').forEach((btn) => {
    btn.onclick = () => {
      const val = btn.dataset.pickerVal;
      haptic('light');
      closePickerSheet();
      onSelect(val);
    };
  });

  // Scroll local dentro da lista do seletor (sem usar scrollIntoView, que puxava a tela de fundo!)
  const listEl = sheet.querySelector('.picker-list');
  const actEl = sheet.querySelector('.picker-opt.active');
  if (listEl && actEl) {
    requestAnimationFrame(() => {
      listEl.scrollTop = Math.max(0, actEl.offsetTop - listEl.clientHeight / 2 + actEl.clientHeight / 2);
    });
  }
}

/**
 * Abre um Bottom Sheet curto de ações secundárias (Progressive Disclosure via botão ⋮).
 * actions: [{ label, iconHtml?, tone?: 'default'|'accent'|'danger', onClick?: fn, action?, attrs? }]
 */
export function openActionSheet({ title = 'Ações', actions = [] } = {}) {
  const backdrop = document.getElementById('picker-backdrop');
  const sheet = document.getElementById('picker-sheet');
  if (!backdrop || !sheet || !actions.length) return;

  const buildAttrs = (attrs = {}) =>
    Object.entries(attrs)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
      .join(' ');

  sheet.innerHTML = `
    <div class="sheet-handle-wrap" aria-hidden="true"><span class="sheet-handle"></span></div>
    <div class="picker-head">
      <div class="modal-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0">${esc(title)}</div>
      <button type="button" class="btn btn-icon" id="picker-close-btn" aria-label="Fechar">${icon('x', 16)}</button>
    </div>
    <div class="picker-list">
      ${actions.map((act, idx) => `
        <button
          type="button"
          class="picker-opt action-sheet-opt ${act.tone === 'danger' ? 'danger' : (act.tone === 'accent' ? 'active' : '')}"
          data-as-idx="${idx}"
          ${act.action ? `data-action="${esc(act.action)}"` : ''}
          ${buildAttrs(act.attrs)}
        >
          <span class="row flex-1" style="gap:10px;min-width:0">
            ${act.iconHtml ? `<span class="action-sheet-ico" aria-hidden="true">${act.iconHtml}</span>` : ''}
            <span class="picker-opt-lbl" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(act.label)}</span>
          </span>
          ${act.meta ? `<span class="tiny mono dim">${esc(act.meta)}</span>` : ''}
        </button>
      `).join('')}
    </div>
  `;

  backdrop.classList.remove('hidden');
  dragPicker(backdrop, sheet);

  const closeBtn = document.getElementById('picker-close-btn');
  if (closeBtn) closeBtn.onclick = () => closePickerSheet();

  sheet.querySelectorAll('[data-as-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = actions[Number(btn.dataset.asIdx)];
      haptic('light');
      closePickerSheet();
      if (typeof item?.onClick === 'function') {
        item.onClick(btn);
      }
    });
  });
}

function openThemedSelectForEl(sel) {
  if (!sel || sel.disabled) return;
  const field = sel.closest('.field');
  const lblEl = field?.querySelector('.label');
  const title = sel.getAttribute('aria-label') || lblEl?.textContent?.trim() || 'Selecionar';

  const items = [];
  Array.from(sel.children).forEach((child) => {
    if (child.tagName === 'OPTGROUP') {
      const gLabel = child.label || '';
      Array.from(child.children).forEach((opt) => {
        if (opt.tagName === 'OPTION') {
          items.push({ value: opt.value, label: opt.textContent.trim(), group: gLabel, disabled: opt.disabled });
        }
      });
    } else if (child.tagName === 'OPTION') {
      items.push({ value: child.value, label: child.textContent.trim(), group: '', disabled: child.disabled });
    }
  });

  if (!items.length) return;
  sel.blur();

  openSelectSheet({
    title,
    items,
    selected: sel.value,
    onSelect: (val) => {
      if (sel.value !== val) {
        sel.value = val;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  });
}

export function initThemedSelects() {
  if (pickerBound || typeof document === 'undefined') return;
  pickerBound = true;

  const backdrop = document.getElementById('picker-backdrop');
  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closePickerSheet();
    });
  }

  // Intercepta abertura nativa no mouse/touch para exibir o menu temático interno do HollowOS
  const intercept = (e) => {
    const sel = e.target?.closest?.('select.select:not([data-native-select="1"])');
    if (!sel || sel.disabled || sel.multiple) return;
    e.preventDefault();
    openThemedSelectForEl(sel);
  };

  document.addEventListener('mousedown', intercept, true);
  document.addEventListener('touchstart', (e) => {
    const sel = e.target?.closest?.('select.select:not([data-native-select="1"])');
    if (!sel || sel.disabled || sel.multiple) return;
    // Marca para abrir no touchend sem disparar popup nativo do Android
    sel.dataset.tapStartY = String(e.touches?.[0]?.clientY || 0);
  }, { passive: true, capture: true });

  document.addEventListener('touchend', (e) => {
    const sel = e.target?.closest?.('select.select:not([data-native-select="1"])');
    if (!sel || sel.disabled || sel.multiple) return;
    const startY = Number(sel.dataset.tapStartY || 0);
    const endY = e.changedTouches?.[0]?.clientY || startY;
    if (Math.abs(endY - startY) < 12) {
      e.preventDefault();
      openThemedSelectForEl(sel);
    }
  }, { passive: false, capture: true });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPickerOpen()) {
      e.stopImmediatePropagation();
      closePickerSheet();
    }
  }, true);
}

/* -------------------- TECLADO DO CELULAR --------------------
 * No navegador o teclado cobre a página sem mudar o tamanho dela: --kb guarda a altura coberta e a folha sobe.
 * No Android o app encolhe sozinho. Nos dois, `kb-open` tira a barra de baixo do caminho e o campo fica à vista.
 */
export function initKeyboardFit() {
  const vv = window.visualViewport;
  const root = document.documentElement;
  if (!vv) return;
  let tallest = Math.max(window.innerHeight, vv.height);
  let width = vv.width;
  const update = () => {
    if (vv.scale > 1.05) return; // zoom com os dedos não é teclado
    if (Math.abs(vv.width - width) > 1) { width = vv.width; tallest = Math.max(window.innerHeight, vv.height); }
    tallest = Math.max(tallest, window.innerHeight, vv.height);
    const active = document.activeElement;
    const field = active?.closest?.('input, textarea, [contenteditable="true"]') || null;
    const shrunk = tallest - vv.height > 120;
    const open = !!field && shrunk;
    const kbInset = open ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    root.style.setProperty('--kb', `${kbInset}px`);
    if (open !== root.classList.contains('kb-open')) root.classList.toggle('kb-open', open);
    if (open && field.closest('#modal-box')) requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' }));
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  document.addEventListener('focusin', () => { setTimeout(update, 60); setTimeout(update, 280); });
  document.addEventListener('focusout', () => setTimeout(update, 140));
}
