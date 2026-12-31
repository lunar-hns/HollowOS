/**
 * Moldura comum da fileira Saúde (Corpo, Treino, Dieta e Mente).
 *
 * Todas as quatro telas seguem o mesmo esqueleto, no padrão da fileira Cadernos & Foco:
 *   1. cabeçalho: título (+ selo) à esquerda; à direita no máximo uma ação principal
 *      e, sempre por último, o botão de ferramenta (lápis ou metas);
 *   2. hero: o resumo de hoje (água/sono, treino do dia, calorias/macros, sessão sugerida);
 *   3. conteúdo principal;
 *   4. doca de atalhos quadrados (o mesmo `.hub-grid.is-dock` de Estudos e Projetos);
 *   5. faixa Sequência dos últimos 7 dias.
 *
 * Animação: o hero e a doca entram só quando a tela abre (não a cada render(); o morph.js
 * reconcilia o DOM e um atributo que some não dispara nada de novo). As barras andam
 * por transform (scaleX), então mudar o valor depois também desliza sem repintar layout.
 */
import { esc } from '../utils.js';
import { icon } from '../icons.js';

/** A tela já está no DOM? Se não, este render é a abertura e pode animar a entrada. */
function isOpening(selector) {
  return typeof document !== 'undefined' && !document.querySelector(selector);
}

/** Botão de ferramenta do cabeçalho: lápis (liga/desliga edição) ou outro ícone. */
export function healthTool({ action, ico = 'edit', label = 'Modo edição', pressed = null, attrs = '' }) {
  const toggle = pressed !== null;
  return `<button type="button" class="btn btn-icon health-tool ${ico === 'edit' ? 'edit-pencil-btn' : ''} ${pressed ? 'active' : ''}" data-action="${esc(action)}" ${toggle ? `aria-pressed="${!!pressed}"` : ''} aria-label="${esc(label)}" title="${esc(label)}" ${attrs}>${icon(ico, 15)}</button>`;
}

/** Barra de progresso do hero (0 a 100). */
export function heroBar(pct, { tone = '', label = '' } = {}) {
  const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  return `<span class="hh-bar" ${tone ? `style="--bar:${tone}"` : ''} role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" ${label ? `aria-label="${esc(label)}"` : ''}><i style="--p:${p / 100}"></i></span>`;
}

/**
 * Linha do hero: ícone, rótulo pequeno, título (+ linha de detalhe), valor/ação à direita e barra opcional.
 * `tone` é um nome de tom (sky, violet...) que alimenta os ícones como no resto do app.
 */
export function heroRow({ ico, tone = '', kicker = '', title = '', meta = '', value = '', action = '', bar = null, cls = '' }) {
  return `
    <div class="hh-row ${cls}" ${tone ? `data-tone="${esc(tone)}"` : ''}>
      <div class="hh-row-top">
        ${ico ? `<span class="hub-tile-ico hh-ico">${icon(ico, 16)}</span>` : ''}
        <span class="hh-text">
          ${kicker ? `<span class="hh-kicker">${kicker}</span>` : ''}
          <strong class="hh-title trunc-1">${title}</strong>
          ${meta ? `<span class="hh-meta trunc-1">${meta}</span>` : ''}
        </span>
        ${value ? `<span class="hh-value">${value}</span>` : ''}
        ${action}
      </div>
      ${bar !== null ? bar : ''}
    </div>`;
}

/** Doca de atalhos: o mesmo componente nas quatro telas. tiles = [{ ico, label, tone, attrs, badge, hint }]. */
export function healthDock(id, tiles) {
  const list = tiles.filter(Boolean);
  if (!list.length) return '';
  const opening = isOpening(`[data-health-dock="${id}"]`);
  return `
    <nav class="hub-grid is-dock health-dock cols-${list.length}" data-health-dock="${esc(id)}" ${opening ? 'data-intro' : ''} aria-label="Atalhos">
      ${list.map((t, i) => `
        <button type="button" class="hub-tile" data-tone="${esc(t.tone || 'slate')}" ${t.attrs} ${t.hint ? `aria-label="${esc(`${t.label}: ${t.hint}`)}" title="${esc(t.hint)}"` : ''} style="--i:${i}">
          <span class="hub-tile-ico">${icon(t.ico, 16)}</span>
          <span class="hub-tile-title">${esc(t.label)}</span>
          ${t.badge ? `<span class="pending-badge ${t.softBadge ? 'is-soft' : ''}">${esc(String(t.badge))}</span>` : ''}
        </button>`).join('')}
    </nav>`;
}

/**
 * Tela inicial de um módulo da fileira Saúde.
 * id: corpo | treino | dieta | mente. hero/body/streak já vêm em HTML.
 */
export function healthShell({ id, title, badge = '', primary = '', tool = '', hero = '', body = '', dock = [], streak = '', cls = '' }) {
  const opening = isOpening(`[data-health="${id}"]`);
  const back = !opening ? '' : (typeof document !== 'undefined' && document.querySelector(`[data-health-sub="${id}"]`) ? 'back' : '');
  return `
    <section class="panel panel-hero health-panel fit-panel ${cls}" data-health="${esc(id)}" ${opening ? 'data-intro' : ''} ${back ? `data-enter="${back}"` : ''}>
      <header class="health-head">
        <div class="health-head-title">
          <div class="sec-title">${esc(title)}</div>
          ${badge}
        </div>
        <div class="health-head-actions">${primary}${tool}</div>
      </header>
      ${hero ? `<div class="health-hero">${hero}</div>` : ''}
      <div class="health-body">${body}</div>
    </section>
    ${healthDock(id, dock)}
    ${streak ? `<div class="health-streak">${streak}</div>` : ''}
  `;
}

/** Subtela (Pratos, Grupo de treino, Conteúdos...): entra deslizando da direita ao abrir. */
export function healthSub(id, html) {
  const fwd = typeof document !== 'undefined' && !!document.querySelector(`[data-health="${id}"]`);
  return `<div class="health-sub" data-health-sub="${esc(id)}" ${fwd ? 'data-enter="fwd"' : ''}>${html}</div>`;
}
