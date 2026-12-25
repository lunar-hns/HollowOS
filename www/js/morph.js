/**
 * Reconciliação de DOM: aplica o HTML novo alterando só o que mudou.
 *
 * O app continua gerando a tela inteira como string (simples de manter), mas em vez de
 * `innerHTML` (que recria tudo a cada clique) os nós existentes são reaproveitados:
 * imagens não piscam, carrosséis mantêm o scroll, o foco e o cursor ficam onde estavam
 * e transições CSS funcionam porque o elemento é o mesmo.
 *
 * Pareamento: elementos com `id` são casados pelo id (mesmo que mudem de posição);
 * os demais, pela posição e pela tag. Não use em áreas onde código anexa eventos
 * diretamente nos elementos marcando-os com atributos (esses atributos seriam removidos).
 */

const FORM_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

function syncAttributes(from, to) {
  // <details>: aberto/fechado é estado do usuário; o template só define o inicial.
  const keep = from.tagName === 'DETAILS' ? 'open' : null;
  const toAttrs = to.attributes;
  for (let i = toAttrs.length - 1; i >= 0; i--) {
    const { name, value } = toAttrs[i];
    if (name !== keep && from.getAttribute(name) !== value) from.setAttribute(name, value);
  }
  const fromAttrs = from.attributes;
  for (let i = fromAttrs.length - 1; i >= 0; i--) {
    const { name } = fromAttrs[i];
    if (name !== keep && !to.hasAttribute(name)) from.removeAttribute(name);
  }
}

/**
 * Campos de formulário: o valor que o usuário digitou vale enquanto o valor original
 * do template não mudar (mesma regra do render: dado por trás igual = digitação continua).
 */
function syncFormState(from, to) {
  if (from.tagName === 'INPUT') {
    const type = (to.getAttribute('type') || 'text').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      syncAttributes(from, to);
      from.checked = to.hasAttribute('checked');
      return;
    }
    if (type === 'file') {
      syncAttributes(from, to);
      return;
    }
    const oldDefault = from.defaultValue;
    const newDefault = to.getAttribute('value') ?? '';
    const dirty = from.value !== oldDefault;
    syncAttributes(from, to);
    if (!dirty || oldDefault !== newDefault) from.value = newDefault;
    return;
  }
  if (from.tagName === 'TEXTAREA') {
    const oldDefault = from.defaultValue;
    const newDefault = to.value;
    const dirty = from.value !== oldDefault;
    syncAttributes(from, to);
    if (oldDefault !== newDefault) from.defaultValue = newDefault;
    if (!dirty || oldDefault !== newDefault) from.value = newDefault;
    return;
  }
  if (from.tagName === 'SELECT') {
    syncAttributes(from, to);
    from.innerHTML = to.innerHTML;
    const selected = to.querySelector('option[selected]');
    from.value = selected ? selected.value : (from.options[0]?.value ?? '');
  }
}

function sameKind(a, b) {
  if (a.nodeType !== b.nodeType) return false;
  if (a.nodeType !== 1) return true;
  return a.tagName === b.tagName && (a.id || '') === (b.id || '');
}

function morphNode(from, to) {
  if (from.nodeType !== 1) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return;
  }
  if (FORM_TAGS.has(from.tagName)) {
    syncFormState(from, to);
    return;
  }
  syncAttributes(from, to);
  morphChildren(from, to);
}

/** Torna os filhos de `fromParent` iguais aos de `toParent`, reaproveitando nós. */
export function morphChildren(fromParent, toParent) {
  const byId = new Map();
  for (let c = fromParent.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && c.id) byId.set(c.id, c);
  }

  const toIds = new Set();
  for (let c = toParent.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && c.id) toIds.add(c.id);
  }

  let cursor = fromParent.firstChild;
  let next = toParent.firstChild;
  while (next) {
    const toNode = next;
    next = next.nextSibling;
    // Elemento com id que saiu do template: remove já, para não travar o pareamento por posição.
    while (cursor && cursor.nodeType === 1 && cursor.id && !toIds.has(cursor.id)) {
      const gone = cursor;
      cursor = cursor.nextSibling;
      byId.delete(gone.id);
      gone.remove();
    }

    let match = null;
    if (toNode.nodeType === 1 && toNode.id) {
      match = byId.get(toNode.id) || null;
      if (match) byId.delete(toNode.id);
    } else if (cursor && !(cursor.nodeType === 1 && cursor.id) && sameKind(cursor, toNode)) {
      match = cursor;
    }

    if (match) {
      if (match !== cursor) fromParent.insertBefore(match, cursor);
      else cursor = cursor.nextSibling;
      morphNode(match, toNode);
    } else {
      // Nó novo: move o próprio nó do template (já parseado) para o lugar.
      fromParent.insertBefore(toNode, cursor);
    }
  }

  // O que sobrou depois do cursor não existe mais no template.
  while (cursor) {
    const rest = cursor;
    cursor = cursor.nextSibling;
    rest.remove();
  }
  // Elementos com id que não foram reaproveitados e ficaram antes do cursor.
  byId.forEach((el) => { if (el.parentNode === fromParent) el.remove(); });
}

/** Atualiza `container` para o HTML dado alterando só as diferenças. */
export function morphInnerHTML(container, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  morphChildren(container, tpl.content);
}
