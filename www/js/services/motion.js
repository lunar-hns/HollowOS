/**
 * Movimento entre telas. O CSS fica em css/motion.css (guia de uso no topo dele).
 *
 * app.js chama playPageEnter() só quando a tela muda (troca de aba, subtela, voltar):
 * re-renders da mesma tela passam pelo morph.js e não animam. A classe `page-enter` sai de
 * #app-main assim que a entrada termina, então nada repete e nenhum transform fica preso
 * (um transform parado em #app-main deslocaria os elementos position: fixed de dentro).
 *
 * Sem View Transitions API de propósito: ela adia a troca do DOM para o quadro seguinte,
 * e o app (e os testes) contam com render() síncrono.
 */

/** Duração máxima da entrada (página + escalonamento de até 12 itens). */
export const PAGE_ENTER_MS = 760;

/** Animações desligadas em Configurações ou sistema pedindo menos movimento. */
export function motionOff() {
  if (typeof document === 'undefined') return true;
  if (document.documentElement.getAttribute('data-animations') === 'off') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

let enterTimer = 0;

/** `dir`: 'forward' (aprofundou: entra da direita), 'back' (voltou: da esquerda) ou 'fade'. */
export function playPageEnter(main, dir = 'fade') {
  if (!main) return;
  clearTimeout(enterTimer);
  main.classList.remove('page-enter');
  if (motionOff()) {
    main.removeAttribute('data-enter');
    return;
  }
  main.setAttribute('data-enter', dir);
  void main.offsetWidth; // reinicia a animação se a troca anterior ainda estava no meio
  main.classList.add('page-enter');
  enterTimer = setTimeout(() => {
    main.classList.remove('page-enter');
    main.removeAttribute('data-enter');
  }, PAGE_ENTER_MS);
}

/** Valores de subtela que equivalem à tela "raiz" da aba (não contam profundidade). */
const ROOT_VALUES = new Set(['', 'hoje', 'today', 'cursos', 'ativos', 'shelf', 'home', 'autocuidado']);

/**
 * Profundidade de navegação a partir da chave da tela de app.js (`aba:sub:extra1:extra2…`).
 * Hoje = 0, uma aba = 1, cada subtela aberta soma 1. `extraDepth` soma níveis que a chave não vê
 * (ex.: seção da Vida aberta a partir de Organização).
 */
export function navDepth(tabKey, extraDepth = 0) {
  const [tab, ...rest] = String(tabKey || '').split(':');
  const opened = rest.filter((part) => !ROOT_VALUES.has(part)).length;
  return (tab === '01' ? 0 : 1) + opened + extraDepth;
}

/** Direção da entrada comparando a profundidade anterior com a nova. */
export function directionFor(prevDepth, nextDepth) {
  if (prevDepth === null || prevDepth === undefined) return 'fade';
  if (nextDepth > prevDepth) return 'forward';
  if (nextDepth < prevDepth) return 'back';
  return 'fade';
}
