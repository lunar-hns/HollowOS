/**
 * Vida › Conquistas: medalhas calculadas do que já foi registrado, dias completos e o mês em números.
 * Só a data de cada medalha é guardada (state.mods.conquistas.got). Contrato em docs/MODULOS.md.
 */
import { state, saveState } from '../../state.js';
import { esc, fmtFullDateBR, fmtMonthYear, plural, safeCopy, todayISO } from '../../utils.js';
import { openModal } from '../../ui.js';
import { icon } from '../../icons.js';
import { playSfx } from '../../services/sound.js';
import { modData, modView } from '../../services/registry.js';
import { shiftMonth } from '../../services/lifeModel.js';
import { fmtCents } from '../../services/models/dinheiro.js';
import { FAMILIES, collect, firstMonth, latest, medalStates, missing, monthGrid, monthStats, nearest, newAwards, undoneAwards } from '../../services/models/conquistas.js';
import { calcDayScore } from '../dados.js';
import { renderVidaHeader } from '../vidaShell.js';

const DEFAULTS = { got: {} };
/** Mês aberto na retrospectiva (só da tela). */
let openMonth = '';

const scoreOf = (iso) => { const s = state.tracker.history?.[iso]?.dayScore; return Number.isFinite(s) ? s : calcDayScore(iso); };
const facts = () => collect(state, todayISO(), scoreOf);
const got = () => modView('conquistas', DEFAULTS).got || {};

/* ==================== DESENHOS ==================== */
/** Formas em grade de 64. Classes: `a` cheio, `b` meio-tom, `l` só linha. */
const pt = (r, deg, cx = 32, cy = 32) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)].map((n) => Math.round(n * 10) / 10);
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((360 / n) * i, i)).join('');
const P = (c, d) => `<path class="${c}" d="${d}"/>`;
const C = (c, x, y, r) => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
const R = (c, x, y, w, h, r = 1.5) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const poly = (c, n, r, turn = 0) => `<polygon class="${c}" points="${ring(n, (d) => `${pt(r, d + turn).join(',')} `)}"/>`;
const star = (c, n, r1, r2) => `<polygon class="${c}" points="${ring(n * 2, (d, i) => `${pt(i % 2 ? r2 : r1, d).join(',')} `)}"/>`;

const FRAMES = {
  dia: C('f', 32, 32, 29),
  const: poly('f', 6, 30),
  corpo: '<rect class="f" x="11" y="11" width="42" height="42" rx="7" transform="rotate(45 32 32)"/>',
  casa: P('f', 'M32 3 59 23V55a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5V23Z'),
  crescer: P('f', 'M4 4H34A26 26 0 0 1 60 30V60H30A26 26 0 0 1 4 34Z')
};

const ART = {
  dia1: P('a', 'M20 38a12 12 0 0 1 24 0Z') + P('l', 'M14 38H50M20 45H44M32 15v6M17 22l4 4M47 22l-4 4'),
  dia5: [[20.5, 20], [26.2, 15], [31.9, 14], [37.6, 17]].map(([x, y]) => R('b', x, y, 4.6, 33 - y, 2.3)).join('') + P('a', 'M20.5 31.5H42.2V39A10.8 10.8 0 0 1 20.5 39Z') + P('b', 'M43.7 36.5 48 29.4A2.5 2.5 0 0 1 52.3 32L45 44.5A3 3 0 0 0 43.7 42Z'),
  dia15: C('l', 32, 32, 19) + C('l', 32, 32, 13) + C('a', 32, 32, 6.5),
  dia50: ring(8, (d) => C('b', ...pt(12, d), 5.2)) + C('a', 32, 32, 7),
  dia100: star('b', 12, 22, 14) + C('a', 32, 32, 9),
  mes10: P('b', 'M32 11C34 20 45 25 45 37A13 13 0 0 1 19 37C19 31 22.5 28 24 23.5 26.5 25 27.5 27 28 29.5 31 25.5 32.5 20 32 11Z') + P('a', 'M32 31C33 35 38.5 37 38.5 42A6.5 6.5 0 0 1 25.5 42C25.5 38 30.5 36 32 31Z'),

  ativo30: P('b', 'M32 32 49 40 32 48 15 40Z') + P('b', 'M32 24 49 32 32 40 15 32Z') + P('a', 'M32 16 49 24 32 32 15 24Z'),
  ativo180: P('b', 'M30 45 41 24 53 45Z') + P('a', 'M11 45 26 17 41 45Z') + C('l', 44, 17, 4),
  volta: P('l', 'M44.5 24A15 15 0 1 0 47 33') + P('a', 'M49 15v13H36Z') + C('b', 32, 32, 5),
  revisao4: P('b', 'M22 17H42C42 25 36 28 34 32 36 36 42 39 42 47H22C22 39 28 36 30 32 28 28 22 25 22 17Z') + P('a', 'M26 24H38C36.5 27 33.5 28.5 32 31.5 30.5 28.5 27.5 27 26 24ZM24 46.5C25 41.5 29 40.5 32 38 35 40.5 39 41.5 40 46.5Z') + P('l', 'M19 16H45M19 48H45'),
  fio3: C('l', 20, 32, 8) + C('l', 32, 32, 8) + C('l', 44, 32, 8) + C('a', 32, 32, 3),
  fio7: ring(7, (_, i) => { const x = i - 3; return C(i === 3 ? 'a' : 'b', 32 + x * 6.6, Math.round((41 - x * x * 1.7) * 10) / 10, i === 3 ? 6.5 : 3.4); }) + P('l', 'M22 19H42'),

  treino5: R('b', 19, 23, 6, 18) + R('b', 39, 23, 6, 18) + R('a', 25, 29.5, 14, 5) + P('l', 'M15 28v8M49 28v8'),
  treino50: P('l', 'M26 30 23 19.5A3 3 0 0 1 26 16H38A3 3 0 0 1 41 19.5L38 30') + P('a', 'M25 28H39A12.5 12.5 0 0 1 39 49H25A12.5 12.5 0 0 1 25 28Z') + P('l is-hi', 'M24.5 41A8 8 0 0 1 28.5 33.5'),
  mov600: P('l', 'M13 32H22L28 19 36 45 42 32H51') + C('a', 32, 32, 3.5),
  sono20: P('a', 'M37 17a16 16 0 1 0 11 23A14 14 0 0 1 37 17Z') + C('b', 44, 25, 2.6) + C('b', 50, 33, 1.8),
  agua20: P('b', 'M32 13C39 22 44 28 44 35a12 12 0 0 1-24 0C20 28 25 22 32 13Z') + P('a', 'M20.5 34c4-3.5 7.5-3.5 11.5 0s7.5 3.5 11.5 0A12 12 0 1 1 20.5 34Z'),
  habito100: poly('b', 8, 17, 22.5) + P('l is-hi', 'M24 32l6 6 11-12'),

  conta6: P('b', 'M20 19H44V51L40 48 36 51 32 48 28 51 24 48 20 51Z') + P('l is-hi', 'M25.5 33 30.5 38 39 28.5'),
  gasto30: C('b', 29, 32, 12) + C('l', 29, 32, 12) + P('l', 'M38 41 47 50') + R('a', 22.8, 33, 3.4, 5.5, 1) + R('a', 27.3, 29.5, 3.4, 9, 1) + R('a', 31.8, 26, 3.4, 12.5, 1),
  freio3: C('b', 32, 35, 15) + R('a', 25.5, 28, 4.5, 14) + R('a', 34, 28, 4.5, 14),
  limite1: P('l', 'M14 27H50') + R('a', 18, 33, 8, 17) + R('b', 28, 37, 8, 13) + R('a', 38, 31, 8, 19),
  casa25: C('l', 25, 28, 7) + C('a', 25, 28, 2.6) + P('l', 'M30 33 45 48M40 43l4-4M45 48l3-3'),
  sai5: R('b', 16, 28, 22, 22, 2.5) + P('l', 'M30 36 48 20') + P('a', 'M51 16v12L39 17Z'),

  meta1: P('l', 'M22 15V50M16 50H29') + P('a', 'M23 16H47L40 24 47 32H23Z'),
  livro1: P('b', 'M31 22C26 18 20 17.5 14 18.5V43c6-1 12-.5 17 3.5Z') + P('a', 'M33 22c5-4 11-4.5 17-3.5V43c-6-1-12-.5-17 3.5Z'),
  livro12: R('a', 17, 40, 30, 8, 2) + R('b', 20, 30, 26, 8, 2) + R('a', 15, 20, 28, 8, 2),
  estudo15: P('b', 'M13 50V42H22V34H31V26H40V18H50V50Z') + P('l', 'M13 42H22V34H31V26H40V18H50') + C('a', 26.5, 27.5, 3.6),
  estudo100: P('l', 'M17 42 26 24 38 33 48 17M38 33 45 47') + C('a', 17, 42, 3.6) + C('b', 26, 24, 3.2) + C('a', 38, 33, 4) + C('b', 48, 17, 3.2) + C('b', 45, 47, 3.2),
  passo30: P('a', 'M18 34C16 27 20 23 24 24 28.5 25 29 30 27 37L20 38.5ZM20.5 41.5 26.5 40.3C27.5 46 21.5 47.5 20.5 41.5Z') + P('b', 'M46 26C48 19 44 15 40 16 35.5 17 35 22 37 29L44 30.5ZM43.5 33.5 37.5 32.3C36.5 38 42.5 39.5 43.5 33.5Z')
};

const medal = (x, size) => `<svg class="cq-medal ${x.earned ? 'on' : 'off'}" data-f="${x.family}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${FRAMES[x.family]}${ART[x.id]}</svg>`;

/* ==================== PÁGINA ==================== */
const whenText = (x) => (x.date ? fmtFullDateBR(x.date) : 'Conquistada');

function renderTop(states) {
  const last = latest(states);
  const next = nearest(states);
  const card = (x, label, sub, extra = '') => `
    <button type="button" class="card cq-top" data-action="cq-open" data-id="${x.id}">
      <span class="tiny muted">${label}</span>
      ${medal(x, 72)}
      <span class="small bold">${esc(x.name)}</span>
      ${extra}
      <span class="tiny muted">${esc(sub)}</span>
    </button>`;
  return `
    <div class="cq-tops mb-3">
      ${last ? card(last, 'Mais recente', whenText(last)) : ''}
      ${next ? card(next, 'Mais perto', missing(next), `<span class="prog cq-prog"><i style="width:${next.pct}%"></i></span>`) : ''}
    </div>`;
}

function renderCollection(states) {
  return FAMILIES.map((f) => {
    const mine = states.filter((x) => x.family === f.id);
    return `
      <div class="cq-family">
        <div class="between"><span class="small">${f.label}</span><span class="tiny mono muted">${mine.filter((x) => x.earned).length}/${mine.length}</span></div>
        <div class="cq-row">${mine.map((x) => `<button type="button" class="cq-item" data-action="cq-open" data-id="${x.id}" aria-label="${esc(`${x.name}, ${x.earned ? 'conquistada' : missing(x)}`)}">${medal(x, 46)}</button>`).join('')}</div>
      </div>`;
  }).join('');
}

function renderCalendar(f) {
  const today = todayISO();
  const month = today.slice(0, 7);
  const g = monthGrid(f.full, month, today);
  const n = g.days.filter((d) => d.on).length;
  return `
    <div class="between mt-3 mb-2"><span class="label mb-0">${fmtMonthYear(month)}</span><span class="tiny muted">${plural(n, 'dia completo', 'dias completos')}</span></div>
    <div class="cq-cal" role="img" aria-label="${esc(`${plural(n, 'dia completo', 'dias completos')} em ${fmtMonthYear(month)}`)}">
      ${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d) => `<b>${d}</b>`).join('')}
      ${'<span></span>'.repeat(g.blanks)}
      ${g.days.map((d) => `<i class="${d.on ? 'on' : ''} ${d.today ? 'is-today' : ''} ${d.future ? 'is-future' : ''}">${d.n}</i>`).join('')}
    </div>`;
}

/** Linhas da retrospectiva: [nome, valor, valor do mês anterior]. */
function retroRows(month, f) {
  const now = monthStats(state, f, month);
  const prev = monthStats(state, f, shiftMonth(month, -1));
  const hours = (n) => (n ? `${String(n).replace('.', ',')} h` : 'sem registro');
  return [
    ['Dias completos', now.full, prev.full],
    ['Treinos', now.workouts, prev.workouts],
    ['Sono médio', hours(now.sleep), hours(prev.sleep)],
    ['Hábitos marcados', now.habits, prev.habits],
    ['Livros terminados', now.books, prev.books],
    ['Gastos', fmtCents(now.spent), fmtCents(prev.spent)]
  ];
}

const retroMonth = () => { const now = todayISO().slice(0, 7); return openMonth && openMonth < now ? openMonth : now; };

function renderRetro(f) {
  const month = retroMonth();
  const now = todayISO().slice(0, 7);
  const rows = retroRows(month, f);
  return `
    <details class="vida-details mt-3 cq-retro">
      <summary><span class="label mb-0">Retrospectiva do mês</span><span class="tiny muted">${plural(rows[0][1], 'dia completo', 'dias completos')}</span></summary>
      <div class="between mb-2">
        <button type="button" class="btn btn-icon" data-action="cq-month" data-dir="-1" aria-label="Mês anterior" ${month <= firstMonth(state, todayISO()) ? 'disabled' : ''}>${icon('chevronLeft', 16)}</button>
        <strong class="small">${fmtMonthYear(month)}</strong>
        <button type="button" class="btn btn-icon" data-action="cq-month" data-dir="1" aria-label="Próximo mês" ${month >= now ? 'disabled' : ''}>${icon('chevronRight', 16)}</button>
      </div>
      <table class="cq-table">
        <thead><tr><th></th><th>${month === now ? 'Até hoje' : 'No mês'}</th><th>Mês anterior</th></tr></thead>
        <tbody>${rows.map(([name, a, b]) => `<tr><th scope="row">${name}</th><td>${esc(String(a))}</td><td class="muted">${esc(String(b))}</td></tr>`).join('')}</tbody>
      </table>
      <button type="button" class="btn btn-sm btn-ghost cq-wide mt-2" data-action="cq-copy">${icon('copy', 13)} Copiar texto</button>
    </details>`;
}

function renderPage() {
  const f = facts();
  const states = medalStates(f, got());
  return `
    <section class="panel">
      ${renderVidaHeader('conquistas', { pencil: false })}
      ${f.full.length ? `<div class="cq-total mb-3"><b class="mono">${f.full.length}</b><span class="small">${f.full.length === 1 ? 'dia completo no total' : 'dias completos no total'}</span></div>` : ''}
      ${renderTop(states)}
      <div class="between mb-2"><span class="label mb-0">Coleção</span><span class="tiny muted">${states.filter((x) => x.earned).length} de ${states.length}</span></div>
      ${renderCollection(states)}
      ${renderCalendar(f)}
      ${renderRetro(f)}
    </section>`;
}

function openMedal(id) {
  const x = medalStates(facts(), got()).find((m) => m.id === id);
  if (!x) return;
  openModal(x.name, `
    <div class="cq-sheet">
      ${medal(x, 128)}
      <span class="small bold">${esc(x.what)}</span>
      ${x.earned ? `<span class="tiny muted">${esc(whenText(x))}</span>` : `<span class="prog cq-prog"><i style="width:${x.pct}%"></i></span><span class="tiny muted">${esc(missing(x))}</span>`}
    </div>`, '', { noAutoFocus: true });
}

/* ==================== GRAVAÇÃO DAS DATAS ==================== */
/**
 * Guarda a data das medalhas recém-alcançadas e devolve só elas: [{ id, name, date }]. A que saiu hoje por um
 * toque errado é retirada em silêncio quando ele é desfeito no mesmo dia.
 * Chame depois de salvar; ela só salva de novo quando há novidade, então não entra em laço.
 */
export function checkAwards() {
  const f = facts();
  const today = todayISO();
  const fresh = newAwards(f, got(), today);
  const ids = Object.keys(fresh);
  const gone = undoneAwards(f, got(), today);
  if (!ids.length && !gone.length) return [];
  const saved = modData('conquistas', DEFAULTS).got;
  gone.forEach((id) => { delete saved[id]; });
  Object.assign(saved, fresh);
  saveState();
  return medalStates(f, got()).filter((x) => ids.includes(x.id)).map(({ id, name, date }) => ({ id, name, date }));
}

/** Um aviso só, mesmo quando várias saem juntas. */
export const awardText = (fresh) => (fresh.length ? `Nova medalha: ${fresh[0].name}${fresh.length > 1 ? ` e mais ${fresh.length - 1}` : ''}` : '');

/* ==================== CONTRATO ==================== */
export const conquistasModule = {
  id: 'conquistas',
  label: 'Conquistas',
  ico: 'trophy',
  render: () => renderPage(),
  status: () => {
    const n = medalStates(facts(), got()).filter((x) => x.earned).length;
    return { text: n ? plural(n, 'medalha', 'medalhas') : 'Ver medalhas' };
  },
  actions: {
    'cq-open': (el) => { playSfx('click'); openMedal(el.dataset.id); },
    'cq-month': (el, render) => { openMonth = shiftMonth(retroMonth(), Number(el.dataset.dir)); playSfx('click'); render(); },
    'cq-copy': () => {
      const month = retroMonth();
      const text = retroRows(month, facts()).map(([name, a, b]) => `${name}: ${a} (mês anterior: ${b})`).join('\n');
      safeCopy(`${fmtMonthYear(month)}\n${text}`, 'Texto copiado');
    }
  }
};
