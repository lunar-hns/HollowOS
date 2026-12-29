/**
 * Vida › Eu: a frase, a pergunta do dia, como vai a vida (uma vez por semana), o humor e, fechados,
 * o quadro, o mural, as cartas e as pausas de tela. O quadro e as reflexões moram em state.vida
 * (selfKnowledge, selfReflectionLog); o resto em state.mods.eu. Contrato em docs/MODULOS.md.
 */
import { state, saveState } from '../../state.js';
import { compressImageFileToDataUrl, esc, fmtFullDateBR, fmtShortDate, safeImageUrl, toast, toastUndo, todayISO, uid } from '../../utils.js';
import { closeModal, openModal } from '../../ui.js';
import { icon } from '../../icons.js';
import { haptic } from '../../services/permissions.js';
import { playSfx } from '../../services/sound.js';
import { modData, modView } from '../../services/registry.js';
import { addDays } from '../../services/lifeModel.js';
import { wellnessDay } from '../../services/wellness.js';
import { HORIZONS, LIFE_AREAS, deltaLabel, isFoodOrWeight, letterReady, lifeCheck, moveBlock, pauseBest, pauseMinutes, sortLetters, spanLabel, waitLabel } from '../../services/models/eu.js';
import { adds, byId, field, input, openForm, removeWithUndo, suggest, val } from '../formKit.js';
import { renderScale } from '../bemestar.js';
import { weekKeyFor } from '../revisao.js';
import { renderEuHubBar, renderVidaHeader } from '../vidaShell.js';
import { normalizeProfile } from '../../services/models/profileKit.js';
import { createProfileHandlers, renderProfileHero, renderProfileMuralAndQa, renderProfileTraitsAndFavs } from '../profileKitUi.js';

const DEFAULTS = { checks: {}, photos: [], letters: [], pauses: [], profile: {} };
const MAX_PHOTOS = 40;
const MOODS = ['Péssimo', 'Baixo', 'Neutro', 'Bom', 'Ótimo'];
const COLORS = [['#40eac4', 'verde-água'], ['#38bdf8', 'azul'], ['#4ade80', 'verde'], ['#f59e0b', 'âmbar'], ['#a855f7', 'roxo'], ['#fb7185', 'rosa']];
const KINDS = [['chips', 'Etiquetas'], ['split', 'Dois lados'], ['mantra', 'Frase'], ['note', 'Texto livre']];

const PROMPTS = [
  'Qual foi a última coisa que fez você perder a noção do tempo de um jeito bom?',
  'Que hábito pequeno, se feito quase todo dia nos próximos 3 meses, mudaria sua paz mental?',
  'Qual limite saudável você precisa proteger melhor nesta semana?',
  'Quando você sente sobrecarga ou travamento, o que realmente ajuda você a respirar e recomeçar?',
  'Do que você tem se orgulhado ultimamente que quase nunca para para reconhecer?',
  'Se você pudesse tirar apenas UMA fricção da sua rotina amanhã, qual seria?',
  'Que tipo de pessoa, ambiente ou conversa deixa você mais leve depois?',
  'O que você faz por medo de errar ou desagradar, e o que faria se escolhesse por curiosidade?',
  'Qual habilidade ou assunto você gostaria de explorar sem a obrigação de ser perfeito?',
  'Como você saberia, hoje à noite, que o dia valeu a pena mesmo não sendo perfeito?'
];

const PRESETS = [
  { kind: 'split', title: 'Meus limites saudáveis', color: '#fb7185', leftLabel: 'Eu digo SIM para', leftItems: ['Pausas reais sem culpa', 'Relações recíprocas e claras', 'Projetos alinhados com minha fase'], rightLabel: 'Eu digo NÃO para', rightItems: ['Compromissos de última hora por pressão', 'Comparação constante nas redes', 'Viver no modo urgência o dia todo'] },
  { kind: 'chips', title: 'Coisas que me trazem paz', color: '#38bdf8', content: '', tags: ['Café sem pressa', 'Música boa no fone', 'Quarto organizado', 'Caminhada no fim da tarde', 'Banho quente'] },
  { kind: 'note', title: 'Para os dias difíceis', color: '#a855f7', content: 'Lembre-se de onde você começou. Dias difíceis não apagam seu progresso. Volte para o básico (água, sono, 1 passo pequeno) e siga em frente com gentileza.' },
  { kind: 'split', title: 'Sinais de alerta', color: '#f59e0b', leftLabel: 'Sinais de que estou saturando', leftItems: ['Irritabilidade por detalhes pequenos', 'Adiar até coisas simples', 'Vontade de sumir ou rolar o feed sem parar'], rightLabel: 'Primeiros socorros', rightItems: ['Ativar o Modo Lite hoje', 'Comer bem, beber água e dormir cedo', 'Conversar com alguém de confiança ou escrever nos Cadernos'] }
];

const view = () => modView('eu', DEFAULTS);
const data = () => modData('eu', DEFAULTS);
const thisWeek = () => weekKeyFor(todayISO());
const blocks = () => state.vida.selfKnowledge || [];
const topMantra = () => blocks().find((b) => b.kind === 'mantra');
const reflections = () => state.vida.selfReflectionLog || [];
const promptOfDay = () => PROMPTS[todayISO().split('-').reduce((a, b) => a + Number(b), 0) % PROMPTS.length];
function list(key) {
  if (!Array.isArray(state.vida[key])) state.vida[key] = [];
  return state.vida[key];
}

/** Reabre as notas da semana já completas para ajustar (só na tela, não grava). */
let adjusting = false;

const more = (id, title, summary, body) => `
  <details class="vida-details" id="eu-d-${id}">
    <summary><span class="label mb-0">${title}</span><span class="tiny muted eu-sum">${summary}</span></summary>
    <div class="col mt-2 mb-3">${body}</div>
  </details>`;
const wideBtn = (action, label) => `<button type="button" class="btn btn-ghost eu-wide" data-action="${action}">+ ${label}</button>`;

/* ==================== COMO VAI A VIDA ==================== */
function renderLife() {
  const c = lifeCheck(view().checks, thisWeek());
  const scale = (a) => [1, 2, 3, 4, 5].map((n) => `<button type="button" class="eu-seg ${n <= a.value ? 'on' : ''}" data-action="eu-nota" data-id="${a.id}" data-v="${n}" aria-pressed="${n === a.value}" aria-label="${a.label}: ${n}"><i></i></button>`).join('');
  if (adjusting) {
    return `
      <section class="card col mb-3" id="eu-life">
        <div class="between"><span class="small bold">Como vai a vida</span><button type="button" class="btn btn-sm btn-primary" data-action="eu-nota-ajustar">Pronto</button></div>
        <div>
          ${c.areas.map((a) => `
            <div class="eu-rate" role="group" aria-label="${a.label}, de 1 a 5"><span class="small">${a.label}</span>${scale(a)}</div>`).join('')}
        </div>
      </section>`;
  }
  if (!c.complete) {
    // Uma área por vez: um toque responde e já traz a próxima.
    const a = c.areas.find((x) => !x.value);
    return `
      <section class="card col mb-3" id="eu-life">
        <div class="between"><span class="tiny muted">Como vai a vida esta semana</span><button type="button" class="btn btn-sm btn-ghost" data-action="eu-nota-ajustar">Ver todas</button></div>
        <div class="between"><strong class="eu-now">${a.label}</strong><span class="tiny mono muted">${c.filled + 1} de ${c.areas.length}</span></div>
        <div class="eu-five" role="group" aria-label="${a.label}, de 1 a 5">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-action="eu-nota" data-id="${a.id}" data-v="${n}" aria-label="${a.label}: ${n} de 5">${n}</button>`).join('')}
        </div>
        <div class="between tiny muted"><span>difícil</span><span>ótimo</span></div>
      </section>`;
  }
  const areas = `
      <div class="eu-areas">
        ${c.areas.map((a) => `
          <button type="button" class="eu-area ${c.focus === a.id ? 'on' : ''}" data-action="eu-area" data-id="${a.id}" aria-label="${a.label}: ${a.value} de 5${a.prev ? `, antes ${a.prev}` : ''}. Dar um passo">
            <span class="eu-area-top"><span class="small trunc-1">${a.label}</span><span class="tiny mono muted">${a.value}${a.delta ? ` (${deltaLabel(a.delta)})` : ''}</span></span>
            <span class="eu-bar"><i style="width:${a.value * 20}%"></i>${a.prev ? `<b style="left:${a.prev * 20}%"></b>` : ''}</span>
          </button>`).join('')}
      </div>
      ${c.prevWeek ? `<div class="tiny muted">O risco marca a semana de ${fmtShortDate(c.prevWeek)}.</div>` : ''}`;
  // Passo escolhido: a semana já está cuidada, fica guardada com o foco no título.
  if (c.focus) return more('vida', 'Como vai a vida', `Foco: ${esc(c.areas.find((a) => a.id === c.focus)?.label || '')}`, `${areas}<button type="button" class="btn btn-ghost" data-action="eu-nota-ajustar">Ajustar notas</button>`);
  return `
    <section class="card col mb-3" id="eu-life">
      <div class="between"><span class="small bold">Como vai a vida</span><button type="button" class="btn btn-sm btn-ghost" data-action="eu-nota-ajustar">Ajustar</button></div>
      <div class="small muted">Qual área merece um passo esta semana?</div>
      ${areas}
    </section>`;
}

function openAreaStep(area, render) {
  openModal(`Um passo: ${area.label}`, field('O que dá para fazer', input('eu-step', '', 'maxlength="90" placeholder="Escolha ou escreva"') + suggest('eu-step', area.ideas), true), `
    <button type="button" class="btn btn-ghost" id="eu-step-goal">Virar meta</button>
    <button type="button" class="btn btn-primary" id="eu-step-task">Fazer hoje</button>`, { noAutoFocus: true });
  const finish = (kind) => () => {
    const text = val('eu-step');
    if (!text) return toast('Escreva um passo pequeno.', 'amber');
    closeModal();
    saveStep(area, kind, text, render);
  };
  byId('eu-step-goal').onclick = finish('goal');
  byId('eu-step-task').onclick = finish('task');
}

function saveStep(area, kind, text, render) {
  const today = todayISO();
  if (kind === 'task') {
    const tag = { trabalho: 'Trabalho', casa: 'Casa', saude: 'Saúde' }[area.id] || 'Pessoal';
    state.standaloneTasks = state.standaloneTasks || [];
    state.standaloneTasks.unshift({ id: uid('st'), done: false, completedDate: '', title: text, tag, recurrence: 'today', days: [], onlyDate: today });
  } else {
    list('goals').unshift({ id: uid('vg'), done: false, title: text, area: area.goal, deadline: '', target: 0, unit: '', current: 0, step: 1, horizon: HORIZONS[0].id, steps: [], photo: '' });
  }
  const checks = data().checks;
  checks[thisWeek()] = { scores: {}, ...checks[thisWeek()], focus: area.id };
  haptic('success');
  playSfx('pop');
  saveState();
  render();
  toast(kind === 'task' ? 'Está na sua lista de hoje.' : 'Está em Metas, neste mês.', 'emerald');
}

/* ==================== HUMOR ==================== */
function renderMood() {
  const today = todayISO();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((iso) => ({ iso, mood: wellnessDay(state, iso).mood }));
  const noted = days.filter((d) => d.mood);
  const letter = (iso) => 'DSTQQSS'[new Date(`${iso}T12:00:00`).getDay()];
  const aria = noted.map((d) => `${fmtShortDate(d.iso)}: ${MOODS[d.mood - 1]}`).join(', ') || 'sem registro';
  const now = days.at(-1).mood;
  return `
    <section class="card col mb-3" id="eu-mood">
      <div class="between"><span class="small bold">Humor</span><span class="tiny muted">${now ? `Hoje: ${MOODS[now - 1].toLowerCase()}` : 'Como está hoje?'}</span></div>
      ${renderScale('mood', now, 'Humor')}
      ${noted.length ? `<div class="eu-mood" role="img" aria-label="${esc(aria)}">${days.map((d) => `<span><i class="${d.mood ? '' : 'off'}" style="height:${d.mood ? d.mood * 9 : 3}px"></i><b>${letter(d.iso)}</b></span>`).join('')}</div>` : ''}
    </section>`;
}

/* ==================== QUADRO ==================== */
const kindBody = {
  mantra: (b) => `<span class="small eu-text">“${esc(b.content)}”</span>`,
  note: (b) => `<span class="small muted eu-text">${esc(b.content || 'Toque para escrever.')}</span>`,
  chips: (b) => `${b.content ? `<span class="tiny muted">${esc(b.content)}</span>` : ''}<span class="row-wrap">${(b.tags || []).map((t) => `<span class="badge eu-tag">${esc(t)}</span>`).join('') || '<span class="tiny muted">Toque para adicionar.</span>'}</span>`,
  split: (b) => `<span class="grid-2">${[[b.leftLabel, b.leftItems], [b.rightLabel, b.rightItems]].map(([l, items]) => `
    <span class="col" style="gap:4px"><span class="tiny bold">${esc(l || '')}</span>${(items || []).map((i) => `<span class="tiny muted eu-li">${esc(i)}</span>`).join('')}</span>`).join('')}</span>`
};

function renderBoard() {
  const board = blocks().filter((b) => b !== topMantra());
  if (!board.length) return '';
  return more('quadro', 'Meu quadro', board.length, `
    ${board.map((b) => `
      <button type="button" class="card eu-block" style="border-left-color:${esc(b.color || COLORS[0][0])}" data-action="eu-bloco" data-id="${esc(b.id)}">
        <span class="small bold">${esc(b.title)}</span>${(kindBody[b.kind] || kindBody.note)(b)}
      </button>`).join('')}
    <div class="eu-two">${wideBtn('eu-bloco', 'Bloco')}<button type="button" class="btn btn-ghost eu-wide" data-action="eu-modelos">Modelos</button></div>`);
}

function openBlock(item, render, kind = 'chips') {
  const cur = item?.kind || kind;
  const board = blocks().filter((b) => b !== topMantra());
  const pos = board.indexOf(item);
  const lines = (id) => val(id).split('\n').map((s) => s.trim()).filter(Boolean);
  const area = (id, value, hint) => `<textarea class="textarea" id="${id}" placeholder="${hint}">${esc(value)}</textarea>`;
  openForm({
    title: item ? 'Editar bloco' : (kind === 'mantra' ? 'Sua frase' : 'Novo bloco'),
    body: `
      ${field('Título', input('eu-bt', item?.title ?? (kind === 'mantra' ? 'Minha frase' : ''), 'maxlength="60" placeholder="Ex: O que me acalma"'))}
      ${field('Formato', `<select class="select" id="eu-bk">${KINDS.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
      <div data-for="chips"><div class="field"><label class="label" for="eu-bg">Itens, separados por vírgula</label>${input('eu-bg', (item?.tags || []).join(', '), 'placeholder="Ex: Autonomia, Curiosidade"')}</div></div>
      <div data-for="split" class="grid-2 mb-3">
        <div class="col">${input('eu-ll', item?.leftLabel || 'O que me faz bem', 'aria-label="Título do primeiro lado"')}${area('eu-li', (item?.leftItems || []).join('\n'), 'Um por linha')}</div>
        <div class="col">${input('eu-rl', item?.rightLabel || 'O que me drena', 'aria-label="Título do segundo lado"')}${area('eu-ri', (item?.rightItems || []).join('\n'), 'Um por linha')}</div>
      </div>
      <div data-for="chips mantra note"><div class="field"><label class="label" for="eu-bc">Texto <span data-for="chips">(opcional)</span></label>${area('eu-bc', item?.content || '', '')}</div></div>
      <div class="field"><span class="label">Cor</span><div class="eu-colors">${COLORS.map(([c, name]) => `<label><input type="radio" name="eu-cor" value="${c}" aria-label="${name}" ${(item?.color || COLORS[0][0]) === c ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div></div>
      ${pos >= 0 && board.length > 1 ? field('Posição no quadro', `<select class="select" id="eu-bp">${board.map((_, i) => `<option value="${i}" ${i === pos ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>`, true) : ''}`,
    list: list('selfKnowledge'), item, make: {}, render,
    read: () => {
      const k = val('eu-bk');
      if (!val('eu-bt')) return 'Dê um título.';
      if (k === 'mantra' && !val('eu-bc')) return 'Escreva a frase.';
      const to = byId('eu-bp') ? Number(val('eu-bp')) : pos;
      if (item && to !== pos) state.vida.selfKnowledge = moveBlock(blocks(), item.id, to);
      return {
        kind: k, title: val('eu-bt'), content: val('eu-bc'),
        color: document.querySelector('[name="eu-cor"]:checked')?.value || COLORS[0][0],
        tags: val('eu-bg').split(',').map((s) => s.trim()).filter(Boolean),
        leftLabel: val('eu-ll'), leftItems: lines('eu-li'), rightLabel: val('eu-rl'), rightItems: lines('eu-ri')
      };
    }
  });
  const sync = () => document.querySelectorAll('#modal-body [data-for]').forEach((el) => el.classList.toggle('hidden', !el.dataset.for.split(' ').includes(byId('eu-bk').value)));
  byId('eu-bk').onchange = sync;
  sync();
}

function openPresets(render) {
  openModal('Modelos de bloco', `<div class="list-stack">${PRESETS.map((p, i) => `
    <button type="button" class="diet-pick-row" data-preset="${i}"><span class="flex-1" style="min-width:0"><span class="small bold" style="display:block">${p.title}</span><span class="tiny muted trunc-1" style="display:block">${p.kind === 'split' ? `${p.leftLabel} / ${p.rightLabel}` : (p.tags?.join(', ') || p.content)}</span></span>${icon('plus', 15)}</button>`).join('')}</div>`, '<button type="button" class="btn btn-ghost" id="eu-blank">Começar em branco</button>', { noAutoFocus: true });
  byId('eu-blank').onclick = () => openBlock(null, render);
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.onclick = () => {
      list('selfKnowledge').push({ id: uid('sk'), content: '', tags: [], leftLabel: '', leftItems: [], rightLabel: '', rightItems: [], ...structuredClone(PRESETS[Number(btn.dataset.preset)]) });
      playSfx('pop');
      saveState();
      closeModal();
      render();
    };
  });
}

/* ==================== REFLEXÕES ==================== */
function openReflection(item, render) {
  const today = todayISO();
  const entry = item || reflections().find((r) => r.date === today);
  let prompt = entry?.prompt || promptOfDay();
  if (entry && !entry.label) entry.label = 'Reflexão';
  openForm({
    title: entry && entry.date !== today ? `Reflexão de ${fmtShortDate(entry.date)}` : 'Reflexão de hoje',
    body: `<p class="small bold mb-2" id="eu-prompt">${esc(prompt)}</p><textarea class="textarea" style="min-height:130px" id="eu-ans" aria-label="Resposta">${esc(entry?.answer || '')}</textarea>
      ${entry ? '' : '<div class="eu-two mt-2"><button type="button" class="btn btn-ghost" id="eu-other">Outra pergunta</button><button type="button" class="btn btn-ghost" id="eu-to-diary">Nos Cadernos</button></div>'}`,
    list: list('selfReflectionLog'), item: entry, make: { date: today }, render,
    read: () => (val('eu-ans') ? { prompt, answer: val('eu-ans'), label: 'Reflexão' } : 'Escreva uma linha, já vale.')
  });
  const other = byId('eu-other');
  if (other) other.onclick = () => { prompt = PROMPTS[(PROMPTS.indexOf(prompt) + 1) % PROMPTS.length]; byId('eu-prompt').textContent = prompt; };
  const diary = byId('eu-to-diary');
  if (diary) diary.onclick = () => { const text = val('eu-ans'); closeModal(); sendToDiary(prompt, text, render); };
}

function sendToDiary(prompt, text, render) {
  const id = uid('d');
  const book = state.diaryBooks[0]?.id || 'noite';
  const today = todayISO();
  state.diary.unshift({
    id, book, title: `Reflexão · ${fmtShortDate(today)}`, mood: 'Inspirado', tags: ['autoconhecimento'], favorite: false,
    content: `${prompt}\n\n${text}`, contentHtml: `<p>${esc(prompt)}</p><p>${esc(text).replace(/\n/g, '<br>') || '<br>'}</p>`,
    attachments: [], links: [], date: today, updatedAt: today
  });
  state.activeTab = '05';
  Object.assign(state.ui, { openDiaryBookId: book, openDiaryEntryId: id, diaryView: 'editor' });
  saveState();
  render();
}

/* ==================== MURAL ==================== */
function renderPhotos() {
  const { photos } = view();
  if (!photos.length) return '';
  return more('mural', 'Mural', `${photos.length} ${photos.length === 1 ? 'foto' : 'fotos'}`, `
    <div class="eu-wall">${photos.map((p) => `
      <button type="button" data-action="eu-foto-abrir" data-id="${esc(p.id)}" aria-label="Abrir ${esc(p.label)}">
        <img src="${esc(safeImageUrl(p.src))}" alt="" loading="lazy">${p.caption ? `<span class="tiny trunc-1">${esc(p.caption)}</span>` : ''}
      </button>`).join('')}</div>
    <label class="btn btn-ghost eu-wide">+ Foto<input type="file" accept="image/*" class="eu-file" data-action="eu-foto"></label>`);
}

function openPhoto(item, render) {
  openForm({
    title: 'Foto do mural',
    body: `<img class="eu-photo mb-3" src="${esc(safeImageUrl(item.src))}" alt="">${field('Legenda (opcional)', input('eu-cap', item.caption, 'maxlength="80"'), true)}`,
    list: data().photos, item, render,
    read: () => ({ caption: val('eu-cap'), label: val('eu-cap') || 'Foto' })
  });
}

/* ==================== CARTAS ==================== */
function renderLetters() {
  const today = todayISO();
  const letters = sortLetters(view().letters, today);
  if (!letters.length) return '';
  const ready = letters.filter((l) => letterReady(l, today) && !l.openedOn).length;
  const sealed = letters.filter((l) => !letterReady(l, today));
  const sum = ready ? `${ready} para abrir` : sealed.length ? `próxima ${waitLabel(today, sealed[0].openOn)}` : 'todas lidas';
  return more('cartas', 'Cartas para o futuro', sum, `
    <div class="list-stack">${letters.map((l) => {
    const open = letterReady(l, today);
    return `
      <button type="button" class="diet-pick-row" data-action="eu-carta-abrir" data-id="${esc(l.id)}">
        <span class="hub-tile-ico" aria-hidden="true">${icon(open ? 'mail' : 'clock', 15)}</span>
        <span class="flex-1"><span class="small bold" style="display:block">${open ? (l.openedOn ? 'Carta lida' : 'Pronta para abrir') : `Abre ${waitLabel(today, l.openOn)}`}</span>
        <span class="tiny muted">Escrita em ${fmtFullDateBR(l.writtenOn)}</span></span>
      </button>`;
  }).join('')}</div>
    ${wideBtn('eu-carta', 'Carta')}`);
}

function openNewLetter(render) {
  const today = todayISO();
  openForm({
    title: 'Carta para o futuro',
    body: `${field('Carta', '<textarea class="textarea" style="min-height:150px" id="eu-lt"></textarea>')}
      ${field('Abrir em', input('eu-ld', addDays(today, 182), `type="date" min="${addDays(today, 1)}"`) + suggest('eu-ld', [[addDays(today, 30), '1 mês'], [addDays(today, 182), '6 meses'], [addDays(today, 365), '1 ano']]), true)}`,
    list: data().letters, item: null, make: { label: 'Carta', writtenOn: today, openedOn: '' }, render,
    read: () => (!val('eu-lt') ? 'Escreva a carta.' : val('eu-ld') <= today ? 'Escolha uma data depois de hoje.' : { text: val('eu-lt'), openOn: val('eu-ld') }),
    done: 'Carta guardada até a data.'
  });
}

function openLetter(item, render) {
  const today = todayISO();
  const open = letterReady(item, today);
  openModal(open ? `Carta de ${fmtFullDateBR(item.writtenOn)}` : 'Carta fechada',
    open ? `<div class="eu-text">${esc(item.text)}</div>` : `<div class="eu-seal"><b class="mono">${waitLabel(today, item.openOn)}</b><span class="small muted">Abre em ${fmtFullDateBR(item.openOn)}</span></div>`,
    '<button type="button" class="btn btn-ghost" id="vg-del">Apagar</button><button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>', { noAutoFocus: true });
  byId('vg-del').onclick = () => { closeModal(); removeWithUndo(data().letters, item, render); };
  if (open && !item.openedOn) { item.openedOn = today; saveState(); render(); }
}

/* ==================== PAUSA DE TELA ==================== */
function renderPauses() {
  const { pauses } = view();
  if (!pauses.length) return '';
  const now = Date.now();
  const sum = pauses.length === 1 ? spanLabel(pauseMinutes(pauses[0], now)) : `${pauses.length} em andamento`;
  return more('pausas', 'Pausa de tela', sum, `
    ${pauses.map((p) => `
      <div class="card row" style="gap:10px">
        <button type="button" class="diet-row-main" data-action="eu-pausa" data-id="${esc(p.id)}">
          <span class="tiny muted eu-wrap">Sem ${esc(p.label)}</span><span class="small bold">${spanLabel(pauseMinutes(p, now))}</span>
          <span class="tiny muted">Maior pausa: ${spanLabel(pauseBest(p, now))}</span>
        </button>
        <button type="button" class="btn btn-ghost" data-action="eu-pausa-recomecar" data-id="${esc(p.id)}" aria-label="Recomeçar pausa de ${esc(p.label)}">Recomeçar</button>
      </div>`).join('')}
    ${wideBtn('eu-pausa', 'Pausa')}`);
}

const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function openPause(item, render) {
  const today = todayISO();
  const since = item ? localDay(item.startedAt) : today;
  openForm({
    title: item ? 'Editar pausa' : 'Nova pausa de tela',
    body: `${field('Ficar sem', input('eu-pl', item?.label, 'maxlength="40" placeholder="Ex: jogos no celular"') + (item ? '' : suggest('eu-pl', ['redes sociais', 'vídeos curtos', 'jogos no celular', 'notícias'])))}
      ${field('Desde (opcional)', input('eu-ps', since, `type="date" max="${today}"`), true)}`,
    list: data().pauses, item, make: { best: 0, startedAt: new Date().toISOString() }, render,
    read: () => {
      const label = val('eu-pl').replace(/^sem\s+/i, '');
      if (!label) return 'Escreva o app ou hábito de tela.';
      if (isFoodOrWeight(label)) return 'Aqui é só para telas e apps.';
      const day = val('eu-ps') || since;
      if (day > today) return 'Escolha uma data até hoje.';
      return day === since ? { label } : { label, startedAt: day === today ? new Date().toISOString() : new Date(`${day}T00:00:00`).toISOString() };
    }
  });
}

function euProfileView() {
  return normalizeProfile(view().profile, {
    avatar: state.profile?.avatarUrl || '',
    location: state.userCity || '',
    headline: topMantra()?.content || ''
  });
}

function setEuProfile(next) {
  data().profile = next;
  if (next.avatar !== (state.profile?.avatarUrl || '')) {
    state.profile = state.profile || {};
    state.profile.avatarUrl = next.avatar || '';
  }
  if (next.location && next.location !== state.userCity) {
    state.userCity = next.location;
  }
}

const EU_PROFILE = createProfileHandlers({
  prefix: 'eu-pk',
  kind: 'eu',
  getProfile: () => euProfileView(),
  setProfile: setEuProfile
});

/* ==================== PÁGINA ==================== */
function renderEu() {
  const v = view();
  const prof = euProfileView();
  const m = topMantra();
  const answer = reflections().find((r) => r.date === todayISO());
  const past = reflections().filter((r) => r !== answer);
  const review = (state.weeklyReviews || []).find((r) => r.week === thisWeek());
  const focus = [...(state.weeklyReviews || [])].reverse().find((r) => String(r.focus || '').trim())?.focus;
  const link = (attrs, ico, title, sub) => `
    <button type="button" class="diet-pick-row" ${attrs}><span class="hub-tile-ico" aria-hidden="true">${icon(ico, 15)}</span>
      <span class="flex-1"><span class="small bold" style="display:block">${title}</span><span class="tiny muted trunc-1" style="display:block">${sub}</span></span>${icon('chevronRight', 14)}</button>`;
  return `
    <section class="panel eu">
      ${renderVidaHeader('eu', { pencil: false })}
      ${renderEuHubBar('eu')}
      ${renderProfileHero({
        name: state.profile?.name || 'Meu perfil',
        subtitle: m ? `“${m.content}”` : '',
        profile: prof,
        kind: 'eu',
        fallbackIcon: 'user',
        editAction: 'eu-pk-look'
      })}
      ${renderProfileTraitsAndFavs({ profile: prof, prefix: 'eu-pk', showFavorites: true })}
      ${m ? `<button type="button" class="eu-quote mb-3" data-action="eu-bloco" data-id="${esc(m.id)}" aria-label="Editar frase">“${esc(m.content)}”</button>` : ''}
      ${renderLife()}
      ${renderMood()}
      <button type="button" class="card col eu-ask mb-3" data-action="eu-refletir">
        <span class="tiny muted">Pergunta de hoje</span>
        <span class="small bold">${esc(answer?.prompt || promptOfDay())}</span>
        ${answer ? `<span class="small muted eu-text">${esc(answer.answer)}</span>` : '<span class="small primary">Responder</span>'}
      </button>
      ${renderProfileMuralAndQa({ profile: prof, prefix: 'eu-pk', includePhotos: false })}
      ${renderBoard()}
      ${past.length ? more('reflexoes', 'Reflexões', past.length, `<div class="list-stack">${past.slice(0, 60).map((r) => `
        <button type="button" class="diet-pick-row" data-action="eu-refletir" data-id="${esc(r.id)}"><span class="flex-1"><span class="tiny muted" style="display:block">${fmtShortDate(r.date)} · ${esc(r.prompt)}</span><span class="small eu-text">${esc(r.answer)}</span></span></button>`).join('')}</div>`) : ''}
      ${renderPhotos()}
      ${renderLetters()}
      ${renderPauses()}
      ${adds([
    ...(m ? [] : [{ label: 'Frase', action: 'eu-frase' }]),
    ...(blocks().some((b) => b !== m) ? [] : [{ label: 'Quadro', action: 'eu-modelos' }]),
    ...(v.photos.length ? [] : [{ html: '<label class="fk-chip">+ Foto<input type="file" accept="image/*" class="eu-file" data-action="eu-foto"></label>' }]),
    ...(v.letters.length ? [] : [{ label: 'Carta para o futuro', action: 'eu-carta' }]),
    ...(v.pauses.length ? [] : [{ label: 'Pausa de tela', action: 'eu-pausa' }])
  ])}
      <div class="list-stack mt-3">
        ${link('data-action="vida-sub" data-sub="dados"', 'barChart', 'Revisão da semana', focus ? `Foco: ${esc(focus)}` : review ? 'Salva' : '3 toques')}
      </div>
    </section>`;
}

const letterToday = (l, iso) => letterReady(l, iso) && (!l.openedOn || l.openedOn === iso);

export const euModule = {
  id: 'eu',
  label: 'Eu',
  ico: 'user',
  render: renderEu,
  status: () => {
    const today = todayISO();
    const v = view();
    if (v.letters.some((l) => letterReady(l, today) && !l.openedOn)) return { text: 'Carta para abrir' };
    const c = lifeCheck(v.checks, thisWeek());
    return { text: c.complete ? 'Semana anotada' : 'Como vai a vida?' };
  },
  today: (iso) => {
    const letters = view().letters.filter((l) => letterToday(l, iso));
    if (!letters.length) return [];
    const n = letters.filter((l) => l.openedOn).length;
    return [{ id: 'cartas', ico: 'mail', title: letters.length === 1 ? 'Abrir sua carta' : 'Abrir suas cartas', sub: letters.length > 1 ? `${n}/${letters.length}` : '', part: n / letters.length, done: n === letters.length, open: true }];
  },
  agenda: (today, days) => view().letters.filter((l) => !l.openedOn && l.openOn >= today && l.openOn <= addDays(today, days))
    .map((l) => ({ id: `carta:${l.id}`, date: l.openOn, title: 'Carta para abrir', ico: 'mail', remind: true })),
  actions: {
    ...EU_PROFILE.actions,
    'eu-nota': (el, render) => {
      const checks = data().checks;
      const week = thisWeek();
      const before = lifeCheck(checks, week).complete;
      const cur = checks[week] = { focus: '', ...checks[week], scores: { ...checks[week]?.scores } };
      cur.scores[el.dataset.id] = Number(el.dataset.v);
      const now = lifeCheck(checks, week).complete;
      haptic('light');
      playSfx(now && !before ? 'complete' : 'click');
      saveState();
      render();
    },
    'eu-nota-ajustar': (_, render) => { adjusting = !adjusting; render(); },
    'eu-area': (el, render) => { const a = LIFE_AREAS.find((x) => x.id === el.dataset.id); if (a) openAreaStep(a, render); },
    'eu-frase': (_, render) => openBlock(null, render, 'mantra'),
    'eu-bloco': (el, render) => openBlock(blocks().find((b) => b.id === el.dataset.id), render),
    'eu-modelos': (_, render) => openPresets(render),
    'eu-refletir': (el, render) => openReflection(reflections().find((r) => r.id === el.dataset.id), render),
    'eu-foto-abrir': (el, render) => { const p = data().photos.find((x) => x.id === el.dataset.id); if (p) openPhoto(p, render); },
    'eu-carta': (_, render) => openNewLetter(render),
    'eu-carta-abrir': (el, render) => { const l = data().letters.find((x) => x.id === el.dataset.id); if (l) openLetter(l, render); },
    'eu-pausa': (el, render) => openPause(data().pauses.find((x) => x.id === el.dataset.id), render),
    'eu-pausa-recomecar': (el, render) => {
      const p = data().pauses.find((x) => x.id === el.dataset.id);
      if (!p) return;
      const prev = { startedAt: p.startedAt, best: p.best };
      Object.assign(p, { best: pauseBest(p, Date.now()), startedAt: new Date().toISOString() });
      haptic('light');
      playSfx('click');
      saveState();
      render();
      toastUndo('Contando de novo a partir de agora', () => { Object.assign(p, prev); saveState(); render(); });
    }
  },
  changes: {
    ...EU_PROFILE.changes,
    'eu-foto': async (el, render) => {
      const file = el.files?.[0];
      if (!file) return;
      const { photos } = data();
      if (photos.length >= MAX_PHOTOS) return toast(`O mural guarda até ${MAX_PHOTOS} fotos. Apague uma para trocar.`, 'amber');
      try {
        const src = safeImageUrl(await compressImageFileToDataUrl(file, 900, 0.8));
        if (!src) throw new Error('formato');
        const photo = { id: uid('ft'), src, caption: '', label: 'Foto', addedOn: todayISO() };
        photos.unshift(photo);
        el.value = '';
        saveState();
        render();
        openPhoto(photo, render);
      } catch (err) {
        toast('Não consegui abrir essa foto.', 'amber');
      }
    }
  }
};
