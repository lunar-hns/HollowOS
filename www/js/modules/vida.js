import { state, saveState } from '../state.js';
import { uid, esc, safeHref, safeImageUrl, compressImageFileToDataUrl, todayISO, fmtShortDate, fmtFullDateBR, money, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import { PLACE_KINDS, searchPlaces } from '../services/places.js';
import { addDays, countdownLabel, daysBetween, eventDate, nextYearly, searchItems } from '../services/lifeModel.js';
import { parseReminderTime } from '../services/notifications.js';
import { renderNoticiasSection } from './noticias.js';
import { dayItems } from '../services/dayPlan.js';
import { renderFillCard } from './preencher.js';
import { getModule, getModules, modulesStatus } from '../services/registry.js';
import { BEMESTAR_ACTIONS, bemEstarStatus, renderBemEstar } from './bemestar.js';
import { GESTAO_ACTIONS, GESTAO_RENDERERS, gestaoStatus } from './vidaGestao.js';
import { fetchWeatherForDate } from '../services/weather.js';
import { DADOS_ACTIONS, renderDadosSection } from './dados.js';
import { renderFundosPage, FUNDOS_ACTIONS } from './fundos.js';
import { renderPomodoroPage } from './estudos.js';
import { suggest } from './formKit.js';
import { isHidden } from '../services/registry.js';
import { playSfx } from '../services/sound.js';
import { reflectAutocuidadoToRoutines } from '../services/sync.js';
import { renderVidaHeader, renderVidaHub, renderScopedHub, vidaSub, vidaEdit, editOnly, VIDA_TABS, VIDA_WORDS } from './vidaShell.js';

const EVENT_OCCASIONS = ['Encontro', 'Amigos', 'Família', 'Aniversário', 'Presente', 'Viagem', 'Compromisso', 'Outro'];
/** O tipo antigo (Passeio, Viagem…) sai da ocasião: não se pergunta duas vezes. */
const EVENT_TYPE_OF = { Encontro: 'Passeio', Presente: 'Presente', Viagem: 'Viagem' };
const EVENT_STATUSES = ['Ideia', 'Planejando', 'Confirmado', 'Feito'];

const DEFAULT_CHECKLIST = [
  'Confirmar horário de funcionamento e endereço',
  'Fazer reserva ou comprar ingresso',
  'Definir transporte',
  'Ter um plano B se chover ou lotar',
  'Confirmar com quem vai junto'
];

/** Botões de criação rápida: já abrem o formulário com o tipo e o checklist certos. */
const EVENT_MODELS = [
  { id: 'encontro', label: 'Encontro', ico: 'heart', occasion: 'Encontro', type: 'Passeio', checklist: DEFAULT_CHECKLIST },
  { id: 'aniversario', label: 'Aniversário', ico: 'sparkles', occasion: 'Aniversário', type: 'Evento', repeat: 'ano', checklist: ['Comprar presente', 'Mandar mensagem no dia'] },
  { id: 'viagem', label: 'Viagem', ico: 'compass', occasion: 'Viagem', type: 'Viagem', checklist: ['Reservar hospedagem', 'Comprar passagem', 'Conferir documentos', 'Fazer a mala'] },
  { id: 'compromisso', label: 'Compromisso', ico: 'clock', occasion: 'Compromisso', type: 'Evento', checklist: [] }
];

function buildMapsHref(ev) {
  const saved = safeHref(ev.mapsUrl);
  if (saved && !ev.placeName && !ev.address) return saved;
  const query = [ev.placeName, ev.address, state.userCity].filter(Boolean).join(', ');
  if (!query) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

async function populateWeatherBox(elId, cityQuery, isoDate) {
  const box = document.getElementById(elId);
  if (!box) return;
  if (!isoDate) {
    box.innerHTML = `<div class="tiny dim">Defina uma data neste plano para ver a previsão do tempo para sair.</div>`;
    return;
  }
  box.innerHTML = `<div class="tiny muted">Consultando previsão do tempo para ${fmtFullDateBR(isoDate)}...</div>`;
  try {
    const wx = await fetchWeatherForDate(cityQuery, isoDate);
    const currentBox = document.getElementById(elId);
    if (!currentBox) return;

    if (wx.status !== 'ok') {
      currentBox.innerHTML = `<div class="tiny muted">${esc(wx.message)}</div>`;
      return;
    }

    const toneCls = wx.outdoorOk ? 'primary' : 'amber';
    currentBox.innerHTML = `
      <div class="between" style="align-items:flex-start">
        <div>
          <div class="tiny mono ${toneCls} bold">${wx.icon} ${esc(wx.label)} · ${wx.min}°C – ${wx.max}°C · Chuva ${wx.rainProb}%</div>
          <div class="tiny muted mt-1">${esc(wx.advice)}</div>
        </div>
        <span class="tiny dim mono">${esc(wx.city)}</span>
      </div>
    `;
  } catch (err) {
    const currentBox = document.getElementById(elId);
    if (currentBox) currentBox.innerHTML = `<div class="tiny dim">Previsão indisponível agora (${esc(err.message)}).</div>`;
  }
}

function renderVidaTodaySubTab() {
  return renderVidaHub({ ...gestaoStatus(), bemestar: bemEstarStatus(), ...modulesStatus() }, dayItems(todayISO()), renderFillCard({ always: true }));
}

/* -------------------- EVENTOS -------------------- */
function renderEventRow(ev) {
  const today = todayISO();
  const done = ev.status === 'Feito';
  const date = eventDate(ev, today);
  const checklist = ev.checklist || [];
  const metaParts = [
    date ? `<span class="primary">${fmtShortDate(date)}${ev.time ? ` ${esc(ev.time)}` : ''}</span>` : '',
    date && !done ? `<span class="amber">${countdownLabel(daysBetween(today, date))}</span>` : '',
    `<span>${esc(ev.occasion || 'Plano')}</span>`,
    ev.repeat === 'ano' ? '<span>todo ano</span>' : '',
    ev.placeName ? `<span class="muted">${esc(ev.placeName)}</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');

  return renderSwipeRow({
    id: ev.id,
    cls: done ? 'is-done' : '',
    surfaceAttrs: `data-action="${vidaEdit() ? 'ev-edit' : 'ev-open'}" data-id="${esc(ev.id)}" role="button" tabindex="0"`,
    titleHtml: esc(ev.title),
    metaHtml: metaParts,
    trailingHtml: `${checklist.length ? `<span class="tiny mono muted">${checklist.filter((c) => c.done).length}/${checklist.length}</span>` : ''}${vidaEdit() ? `<button type="button" class="btn btn-icon danger" data-action="ev-del" data-id="${esc(ev.id)}" aria-label="Apagar ${esc(ev.title)}">${icon('trash', 13)}</button>` : `<span class="dim">${icon('chevronRight', 14)}</span>`}`,
    rightSwipe: done ? null : { label: 'Feito', ico: 'check', tone: 'accent', action: 'ev-done', attrs: { id: ev.id } },
    leftActions: editOnly([
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'ev-edit', attrs: { id: ev.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'ev-del', attrs: { id: ev.id } }
    ]),
    showDesktopMore: false
  });
}

function renderEventosSubTab() {
  const today = todayISO();
  const all = state.vida.events || [];
  // Viagem tem página própria; aqui só se ela estiver escondida (sai uma cópia do mesmo plano).
  const models = EVENT_MODELS.filter((m) => m.id !== 'viagem' || isHidden('viagens'));
  const cats = ['Todos', ...EVENT_OCCASIONS.filter((o) => all.some((e) => e.occasion === o || e.type === o))];
  const filter = all.length > 6 && cats.includes(state.ui.eventFilter) ? state.ui.eventFilter : 'Todos';
  const events = all.filter((ev) => filter === 'Todos' || ev.occasion === filter || ev.type === filter);
  const when = (e) => eventDate(e, today);
  const open = events.filter((e) => e.status !== 'Feito');
  const upcoming = open.filter((e) => when(e) >= today).sort((a, b) => (when(a) + (a.time || '')).localeCompare(when(b) + (b.time || '')));
  const ideas = open.filter((e) => !when(e));
  const past = events.filter((e) => e.status === 'Feito' || (when(e) && when(e) < today)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const group = (title, list) => list.length ? `
    <div class="col mb-3" style="gap:6px">
      <div class="between"><span class="label mb-0">${title}</span><span class="tiny muted">${list.length}</span></div>
      <div class="list-stack">${list.map(renderEventRow).join('')}</div>
    </div>` : '';

  return `
    <section class="panel">
      ${renderVidaHeader('eventos', { pencil: vidaEdit() })}

      <div class="hub-grid is-dock mb-3">
        ${models.map((m) => `
          <button type="button" class="hub-tile" data-action="ev-add" data-model="${m.id}" aria-label="Novo: ${m.label}">
            <span class="hub-tile-ico">${icon(m.ico, 17)}</span><span class="hub-tile-title">${m.label}</span>
          </button>`).join('')}
        <button type="button" class="hub-tile" data-action="ev-discover" aria-label="Achar lugares perto">
          <span class="hub-tile-ico">${icon('mapPin', 17)}</span><span class="hub-tile-title">Lugares</span>
        </button>
      </div>

      ${cats.length > 2 && all.length > 6 ? `
        <div class="notes-tags-strip mb-3">
          ${cats.map((cat) => `<button type="button" class="notes-tag-pill ${filter === cat ? 'active' : ''}" data-action="ev-filter" data-cat="${cat}" aria-pressed="${filter === cat}">${cat}</button>`).join('')}
        </div>` : ''}

      ${group('Próximos', upcoming)}
      ${group('Ideias sem data', ideas)}
      ${past.length ? `
        <details class="vida-details">
          <summary><span class="label mb-0">Feitos e passados</span><span class="tiny muted">${past.length}</span></summary>
          <div class="list-stack mt-2">${past.map(renderEventRow).join('')}</div>
        </details>` : ''}
      ${!events.length ? `
        <div class="empty-state-box">
          <div class="empty-state-title">Nenhum plano ainda</div>
        </div>` : ''}
    </section>
  `;
}

const ORG_HUB_ITEMS = [
  { id: 'casa', label: 'Casa', ico: 'home', tone: 'violet', sub: 'Limpeza, compras e manutenção' },
  { id: 'dinheiro', label: 'Dinheiro', ico: 'wallet', tone: 'emerald', sub: 'Contas, orçamento e gastos' },
  { id: 'documentos', label: 'Arquivos', ico: 'archive', tone: 'sky', sub: 'Documentos, contratos e garantias' },
  { id: 'viagens', label: 'Viagens', ico: 'plane', tone: 'slate', sub: 'Roteiros, malas e hospedagem' }
];

const EXTRAS_HUB_ITEMS = [
  { id: 'pomodoro', label: 'Pomodoro', ico: 'clock', tone: 'violet', sub: 'Cronômetro e rotina de foco configurável' },
  { id: 'noticias', label: 'Notícias', ico: 'globe', tone: 'sky', sub: 'Manchetes do dia e clima' },
  { id: 'conquistas', label: 'Conquistas', ico: 'trophy', tone: 'slate', sub: 'Medalhas e marcos alcançados' },
  { id: 'dados', label: 'Dados & Revisão', ico: 'barChart', tone: 'emerald', sub: 'Histórico, gráficos e revisão da semana' }
];

function allVidaStatus() {
  return { ...gestaoStatus(), bemestar: bemEstarStatus(), ...modulesStatus() };
}

export function renderVida(render = () => {}) {
  const sub = vidaSub();
  if (sub === 'hoje') return renderVidaTodaySubTab();
  if (sub === 'organizacao') return renderScopedHub('Organização', 'violet', ORG_HUB_ITEMS, allVidaStatus());
  if (sub === 'extras') return renderScopedHub('Ferramentas', 'sky', EXTRAS_HUB_ITEMS, allVidaStatus());
  const mod = getModule(sub);
  if (mod?.render) return mod.render(render);
  if (sub === 'noticias') {
    return renderNoticiasSection(render, state.ui.vidaReturnTo === 'vida' ? { action: 'vida-sub' } : { action: 'go-home' });
  }
  if (sub === 'bemestar') return renderBemEstar();
  if (GESTAO_RENDERERS[sub]) return GESTAO_RENDERERS[sub]();
  if (sub === 'dados') return renderDadosSection();
  if (sub === 'pomodoro') return renderPomodoroPage(renderVidaHeader('pomodoro', { pencil: false, actions: '<button type="button" class="btn btn-xs btn-ghost" data-action="pomo-config">Tempos</button>' }));
  if (sub === 'fundos') return renderFundosPage();
  if (sub === 'eventos') return renderEventosSubTab();
  return renderVidaTodaySubTab();
}

/* -------------------- MODAIS: EVENTO -------------------- */
/** "Adicionar ao Google Agenda" com os dados preenchidos. */
function buildCalendarHref(ev, date) {
  if (!date) return '';
  const d = date.replace(/-/g, '');
  const t = parseReminderTime(ev.time);
  let dates;
  if (t) {
    const start = new Date(`${date}T${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}:00`);
    const end = new Date(start.getTime() + 2 * 3600000);
    const f = (x) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}T${String(x.getHours()).padStart(2, '0')}${String(x.getMinutes()).padStart(2, '0')}00`;
    dates = `${f(start)}/${f(end)}`;
  } else {
    const next = new Date(`${date}T12:00:00`);
    next.setDate(next.getDate() + 1);
    dates = `${d}/${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
  }
  const params = new URLSearchParams({
    action: 'TEMPLATE', text: ev.title || 'Evento', dates,
    details: ev.notes || '', location: [ev.placeName, ev.address].filter(Boolean).join(', ')
  });
  if (ev.repeat === 'ano') params.set('recur', 'RRULE:FREQ=YEARLY');
  return `https://calendar.google.com/calendar/render?${params}`;
}

function openEventDetailModal(ev, render) {
  const date = eventDate(ev, todayISO());
  const img = safeImageUrl(ev.imageUrl);
  const mapsHref = buildMapsHref(ev);
  const linkHref = safeHref(ev.linkUrl);
  const calHref = buildCalendarHref(ev, date);
  const hasPlace = !!(ev.placeName || ev.address || safeHref(ev.mapsUrl));

  openModal(
    ev.title,
    `
      <div class="col">
        ${img ? `<img src="${esc(img)}" alt="" class="event-cover-lg">` : ''}
        <div class="row-wrap">
          <span class="badge badge-cyan">${esc(ev.occasion)}</span>
          <span class="badge">${esc(ev.status)}</span>
          ${Number(ev.budget) ? `<span class="badge">${money(ev.budget)}</span>` : ''}
          ${date ? `<span class="badge">${fmtFullDateBR(date)}${ev.time ? ` · ${esc(ev.time)}` : ''}</span>` : '<span class="badge">Sem data</span>'}
          ${ev.repeat === 'ano' ? '<span class="badge">Todo ano</span>' : ''}
        </div>

        ${date ? '<div class="card" id="ev-wx-box"><div class="tiny muted">Carregando previsão do tempo...</div></div>' : ''}

        ${hasPlace ? `
          <div class="card">
            <div class="small bold">${esc(ev.placeName || ev.address || 'Local')}</div>
            ${ev.placeName && ev.address ? `<div class="tiny muted mt-1">${esc(ev.address)}</div>` : ''}
          </div>` : ''}
        ${(hasPlace && mapsHref) || calHref || linkHref ? `
          <div class="row-wrap" style="gap:6px">
            ${hasPlace && mapsHref ? `<a class="btn btn-sm btn-ghost" href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer">${icon('mapPin', 13)} Abrir no mapa</a>` : ''}
            ${calHref ? `<a class="btn btn-sm btn-ghost" href="${esc(calHref)}" target="_blank" rel="noopener noreferrer">${icon('calendar', 13)} Google Agenda</a>` : ''}
            ${linkHref ? `<a class="btn btn-sm btn-ghost" href="${esc(linkHref)}" target="_blank" rel="noopener noreferrer">${icon('external', 13)} Site salvo</a>` : ''}
          </div>` : ''}

        ${ev.notes ? `<div class="card"><p class="small muted" style="white-space:pre-line">${esc(ev.notes)}</p></div>` : ''}

        <div class="card col">
          <div class="between">
            <div class="label mb-0">Checklist</div>
            <button type="button" class="btn btn-xs btn-ghost" id="evd-add-default">+ Itens padrão</button>
          </div>
          ${(ev.checklist || []).map(ck => `
            <button type="button" class="sub-row" data-ev-ck="${esc(ck.id)}" aria-pressed="${!!ck.done}">
              <span class="chk ${ck.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${ck.done ? '✓' : ''}</span>
              <span class="small ${ck.done ? 'strike' : ''}">${esc(ck.text)}</span>
            </button>
          `).join('') || '<p class="tiny muted">Sem checklist ainda.</p>'}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" id="evd-edit">Editar</button>
      ${ev.status === 'Feito' ? '<button type="button" class="btn btn-primary" data-action="close-modal">Fechar</button>' : '<button type="button" class="btn btn-primary" id="evd-done">Marcar como feito</button>'}
    `,
    { noAutoFocus: true }
  );

  if (date) populateWeatherBox('ev-wx-box', state.userCity || ev.address || '', date);

  document.querySelectorAll('[data-ev-ck]').forEach(btn => {
    btn.onclick = () => {
      const ck = (ev.checklist || []).find(c => c.id === btn.dataset.evCk);
      if (!ck) return;
      ck.done = !ck.done;
      saveState();
      render();
      openEventDetailModal(ev, render);
    };
  });

  document.getElementById('evd-add-default').onclick = () => {
    ev.checklist = ev.checklist || [];
    DEFAULT_CHECKLIST.forEach(text => {
      if (!ev.checklist.some(c => c.text === text)) ev.checklist.push({ id: uid('ec'), text, done: false });
    });
    saveState();
    render();
    openEventDetailModal(ev, render);
  };

  document.getElementById('evd-edit').onclick = () => openEventFormModal(ev, render);
  const doneBtn = document.getElementById('evd-done');
  if (doneBtn) doneBtn.onclick = () => { closeModal(); completeEvent(ev, render); };
}

/** Evento comum vira "Feito"; o que repete todo ano pula para a próxima data. */
function completeEvent(ev, render) {
  const prev = { status: ev.status, date: ev.date, checklist: ev.checklist };
  const yearly = ev.repeat === 'ano' && ev.date;
  if (yearly) {
    const current = eventDate(ev, todayISO());
    const after = new Date(`${current}T12:00:00`);
    after.setDate(after.getDate() + 1);
    ev.date = nextYearly(ev.date, `${after.getFullYear()}-${String(after.getMonth() + 1).padStart(2, '0')}-${String(after.getDate()).padStart(2, '0')}`);
    ev.checklist = (ev.checklist || []).map((c) => ({ ...c, done: false }));
  } else {
    ev.status = 'Feito';
  }
  haptic('success');
  playSfx('check');
  saveState();
  render();
  toastUndo(yearly ? `"${ev.title}" fica para ${fmtFullDateBR(ev.date)}` : `"${ev.title}" marcado como feito`, () => {
    Object.assign(ev, prev);
    saveState();
    render();
  });
}

/** Hoje, amanhã e o próximo sábado, sem repetir o dia. */
function quickDays() {
  const today = todayISO();
  const toSaturday = (6 - new Date(`${today}T12:00:00`).getDay() + 7) % 7;
  return [[today, 'Hoje'], [addDays(today, 1), 'Amanhã'], ...(toSaturday > 1 ? [[addDays(today, toSaturday), 'Sábado']] : []), [addDays(today, 7), 'Em 7 dias']];
}

function removeEvent(ev, render) {
  const list = state.vida.events;
  const idx = list.indexOf(ev);
  if (idx < 0) return;
  list.splice(idx, 1);
  haptic('warning');
  saveState();
  render();
  toastUndo(`"${ev.title}" removido`, () => {
    state.vida.events.splice(Math.min(idx, state.vida.events.length), 0, ev);
    saveState();
    render();
  });
}

/** `ev` = evento salvo (edição) ou null; `preset` preenche um evento novo. */
function openEventFormModal(ev, render, preset = null) {
  const cur = ev || preset || {};
  const t = parseReminderTime(cur.time);
  const timeValue = t ? `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}` : '';
  let imageUrl = cur.imageUrl || '';
  openModal(
    ev ? 'Editar plano' : 'Novo plano',
    `
      <div class="field"><label class="label" for="fev-t">O que é</label><input class="input" id="fev-t" value="${esc(cur.title || '')}" placeholder="Ex: jantar, consulta, show"></div>
      <div class="field"><label class="label" for="fev-d">Dia (opcional)</label><input class="input" type="date" id="fev-d" value="${esc(cur.date || '')}">
        ${ev ? '' : suggest('fev-d', quickDays(), { value: cur.date || '' })}</div>
      <div class="grid-2 fev-two">
        <div class="field"><label class="label" for="fev-hr">Hora (opcional)</label><input class="input" type="time" id="fev-hr" value="${timeValue}"></div>
        <div class="field"><label class="label" for="fev-pl">Lugar (opcional)</label><input class="input" id="fev-pl" value="${esc(cur.placeName || '')}"></div>
      </div>
      <div class="card mb-3" id="fev-wx-preview" hidden></div>
      <details class="vida-details" id="fev-more">
        <summary><span class="small">Mais opções</span></summary>
        <div class="mt-2">
      <div class="grid-2 fev-two">
        <div class="field"><label class="label" for="fev-o">Ocasião</label><select class="select" id="fev-o">${EVENT_OCCASIONS.map(o => `<option ${cur.occasion === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="fev-st">Situação</label><select class="select" id="fev-st">${EVENT_STATUSES.map(s => `<option ${(cur.status || 'Planejando') === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="fev-rp">Repetir</label><select class="select" id="fev-rp"><option value="">Não repete</option><option value="ano" ${cur.repeat === 'ano' ? 'selected' : ''}>Todo ano</option></select></div>
        <div class="field"><label class="label" for="fev-rm">Lembrete</label><select class="select" id="fev-rm"><option value="1">Véspera e no dia</option><option value="0" ${cur.remind === false ? 'selected' : ''}>Sem lembrete</option></select></div>
        <div class="field"><label class="label" for="fev-ad">Endereço</label><input class="input" id="fev-ad" value="${esc(cur.address || '')}"></div>
        <div class="field"><label class="label" for="fev-b">Orçamento (R$)</label><input class="input" type="number" min="0" inputmode="decimal" id="fev-b" value="${esc(cur.budget || '')}"></div>
      </div>
      <div class="field"><label class="label" for="fev-no">Notas</label><textarea class="textarea" id="fev-no">${esc(cur.notes || '')}</textarea></div>
      <div class="field"><label class="label" for="fev-ck">Checklist, um por linha</label><textarea class="textarea" id="fev-ck">${esc((cur.checklist || []).map(c => c.text ?? c).join('\n'))}</textarea></div>
      ${renderPhotoField('fev')}
        </div>
      </details>
    `,
    `
      ${ev ? '<button type="button" class="btn btn-ghost" id="fev-del">Apagar</button>' : ''}
      <button type="button" class="btn btn-primary" id="fev-save">Salvar</button>
    `
  );

  bindPhotoField('fev', imageUrl, (url) => { imageUrl = url; });
  const dateInp = document.getElementById('fev-d');
  const checkFormWeather = () => {
    const show = !!dateInp.value && !!(state.userCity || document.getElementById('fev-ad').value.trim()); // sem cidade não há previsão
    document.getElementById('fev-wx-preview').hidden = !show;
    if (show) populateWeatherBox('fev-wx-preview', state.userCity || document.getElementById('fev-ad')?.value.trim() || '', dateInp.value);
  };
  const del = document.getElementById('fev-del');
  if (del) del.onclick = () => { closeModal(); removeEvent(ev, render); };
  dateInp.addEventListener('change', checkFormWeather);
  if (dateInp.value) checkFormWeather();

  document.getElementById('fev-save').onclick = () => {
    const title = document.getElementById('fev-t').value.trim();
    if (!title) return toast('Informe o título.', 'amber');

    const prevMap = new Map((ev?.checklist || []).map(c => [c.text.toLowerCase(), c]));
    const checklist = document.getElementById('fev-ck').value
      .split('\n')
      .map(l => l.trim())
      .filter(Boolean)
      .map(line => {
        const prev = prevMap.get(line.toLowerCase());
        return prev ? { ...prev, text: line } : { id: uid('ec'), text: line, done: false };
      });

    const payload = {
      title,
      occasion: document.getElementById('fev-o').value,
      type: ev?.type && document.getElementById('fev-o').value === ev.occasion ? ev.type : (EVENT_TYPE_OF[document.getElementById('fev-o').value] || 'Evento'),
      status: document.getElementById('fev-st').value,
      date: dateInp.value,
      time: document.getElementById('fev-hr').value,
      repeat: document.getElementById('fev-rp').value,
      remind: document.getElementById('fev-rm').value === '1',
      budget: Math.max(0, Number(document.getElementById('fev-b').value) || 0),
      placeName: document.getElementById('fev-pl').value.trim(),
      address: document.getElementById('fev-ad').value.trim(),
      imageUrl,
      notes: document.getElementById('fev-no').value.trim(),
      checklist
    };

    if (ev) Object.assign(ev, payload);
    else state.vida.events.unshift({ id: uid('ev'), mapsUrl: '', linkUrl: '', ...payload });

    saveState();
    closeModal();
    render();
    toast('Plano salvo!', 'emerald');
  };
}

/* Foto do aparelho (eventos e estantes). */
const renderPhotoField = (id) => `
  <div class="field mb-0">
    <span class="label">Foto (opcional)</span>
    <div class="row" style="gap:10px">
      <img id="${id}-img-prev" alt="" class="media-cover" style="display:none">
      <label class="btn btn-sm btn-ghost" style="cursor:pointer">${icon('image', 13)} Escolher foto<input type="file" accept="image/*" class="hidden" id="${id}-img-file"></label>
      <button type="button" class="btn btn-sm btn-ghost" id="${id}-img-del" style="display:none">Remover</button>
    </div>
  </div>`;

function bindPhotoField(id, initial, onChange) {
  const prev = document.getElementById(`${id}-img-prev`);
  const del = document.getElementById(`${id}-img-del`);
  const show = (url) => {
    const src = safeImageUrl(url);
    if (src) prev.src = src;
    prev.style.display = src ? '' : 'none';
    del.style.display = src ? '' : 'none';
  };
  show(initial);
  document.getElementById(`${id}-img-file`).onchange = (e) => {
    compressImageFileToDataUrl(e.target.files?.[0], 900, 0.82)
      .then((url) => { onChange(url); show(url); })
      .catch(() => toast('Não foi possível ler esta imagem.', 'rose'));
  };
  del.onclick = () => { onChange(''); show(''); };
}

/* Lugares reais por perto (OpenStreetMap), por categoria ou por palavra. */
function openDiscoverModal(render) {
  let kindId = PLACE_KINDS[0].id;
  let request = 0;
  openModal(
    'Achar lugares perto',
    `
      <div class="col">
        <div class="field mb-0"><label class="label">Cidade</label><input class="input" id="evp-city" value="${esc(state.userCity || '')}" placeholder="Ex: Curitiba, PR"></div>
        <div class="hub-grid">
          ${PLACE_KINDS.map((k) => `<button type="button" class="hub-tile" data-place-kind="${k.id}" aria-pressed="false"><span class="hub-tile-ico">${icon(k.ico, 15)}</span><span class="hub-tile-body"><span class="hub-tile-title">${k.label}</span></span></button>`).join('')}
        </div>
        <div class="row" style="gap:6px">
          <input class="input flex-1" id="evp-q" placeholder="Ou procure: sushi, boliche…" aria-label="Procurar lugar">
          <button type="button" class="btn btn-primary" id="evp-go" aria-label="Procurar">${icon('search', 14)}</button>
        </div>
        <div id="evp-out" class="col" aria-live="polite"></div>
      </div>
    `,
    '<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>',
    { noAutoFocus: true }
  );

  const run = async (query) => {
    const city = document.getElementById('evp-city').value.trim();
    const out = document.getElementById('evp-out');
    if (!city) return toast('Informe a cidade.', 'amber');
    if (!state.userCity) { state.userCity = city; saveState(); }
    const mine = ++request;
    out.innerHTML = '<p class="tiny muted">Procurando…</p>';
    try {
      const list = await searchPlaces({ city, kindId, query });
      if (mine !== request || !out.isConnected) return;
      out.innerHTML = list.map((p, i) => `
        <div class="card col" style="gap:6px">
          <strong class="small">${esc(p.name)}</strong>
          ${[p.detail, p.address, p.hours].filter(Boolean).map((x) => `<div class="tiny muted">${esc(x)}</div>`).join('')}
          <div class="row-wrap" style="gap:6px">
            <a class="btn btn-sm btn-ghost" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${city}`)}" target="_blank" rel="noopener noreferrer">${icon('mapPin', 13)} Mapa</a>
            <button type="button" class="btn btn-sm btn-primary" data-place-plan="${i}">Planejar aqui</button>
          </div>
        </div>`).join('');
      out.querySelectorAll('[data-place-plan]').forEach((btn) => {
        btn.onclick = () => {
          const p = list[Number(btn.dataset.placePlan)];
          openEventFormModal(null, render, { title: p.name, placeName: p.name, address: p.address, checklist: DEFAULT_CHECKLIST });
        };
      });
    } catch (err) {
      if (mine === request && out.isConnected) out.innerHTML = `<p class="tiny amber">${esc(navigator.onLine === false ? 'Você está sem internet.' : (err.message || 'Não foi possível buscar agora.'))}</p>`;
    }
  };

  document.querySelectorAll('[data-place-kind]').forEach((btn) => {
    btn.onclick = () => {
      kindId = btn.dataset.placeKind;
      document.querySelectorAll('[data-place-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      run('');
    };
  });
  const q = document.getElementById('evp-q');
  document.getElementById('evp-go').onclick = () => run(q.value.trim());
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(q.value.trim()); });
}

export function openImpulseModal(render = () => {}) {
  let secondsLeft = 10;
  let timerId = null;

  openModal(
    'Freio de Impulso',
    `
      <div style="text-align:center;padding:8px 0">
        <div class="mono bold danger" id="imp-count" style="font-size:40px">${secondsLeft}s</div>
        <p class="tiny muted">Respire antes de decidir gastar fora do plano.</p>
      </div>
      <div class="card mt-3 col small">
        <label class="row" style="cursor:pointer"><input type="checkbox"> Estava no meu planejamento?</label>
        <label class="row" style="cursor:pointer"><input type="checkbox"> Cabe no orçamento deste mês?</label>
        <label class="row" style="cursor:pointer"><input type="checkbox"> Posso esperar até amanhã?</label>
      </div>
      <div class="field mt-3">
        <label class="label">Item / Valor (R$)</label>
        <div class="grid-2">
          <input class="input" id="imp-label" placeholder="Ex: Lanche fora / Jogo">
          <input class="input" type="number" step="0.01" min="0" id="imp-val" placeholder="0.00">
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" id="imp-delay">Adiar 24h</button>
      <button type="button" class="btn btn-primary" id="imp-save">Segurei o gasto</button>
    `,
    {
      onClose: () => {
        if (timerId) {
          clearInterval(timerId);
          timerId = null;
        }
      }
    }
  );

  const endMs = Date.now() + secondsLeft * 1000;
  timerId = setInterval(() => {
    secondsLeft = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
    const countEl = document.getElementById('imp-count');
    if (!countEl) {
      clearInterval(timerId);
      timerId = null;
      return;
    }
    countEl.textContent = secondsLeft > 0 ? `${secondsLeft}s` : 'Pronto ✓';
    if (secondsLeft <= 0) {
      countEl.classList.remove('danger');
      countEl.classList.add('primary');
      clearInterval(timerId);
      timerId = null;
    }
  }, 250);

  document.getElementById('imp-save').onclick = () => {
    const label = document.getElementById('imp-label').value.trim() || 'Gasto evitado';
    const amount = Math.max(0, Number(document.getElementById('imp-val').value) || 0);
    state.impulseHistory.unshift({ id: uid('im'), label, amount, date: todayISO() });
    saveState();
    closeModal();
    render();
    toast(`${money(amount)} economizados.`, 'emerald');
  };

  document.getElementById('imp-delay').onclick = () => {
    const label = document.getElementById('imp-label').value.trim() || 'Decisão adiada';
    const amount = Math.max(0, Number(document.getElementById('imp-val').value) || 0);
    state.inbox.unshift({
      id: uid('in'),
      text: `Reavaliar compra (24h): ${label} (${money(amount)})`,
      tag: 'Pessoal',
      priority: 'Média',
      done: false
    });
    saveState();
    closeModal();
    render();
    toast('Adiado para o Inbox!', 'amber');
  };
}

/* -------------------- ACHAR E ABRIR -------------------- */
/** Vai para a seção e, com `id` (o do item ou o da linha na Agenda), já abre a página dele. */
function openSection(sub, id, render) {
  const hit = (list, ids) => (id ? (list || []).find((x) => ids(x).includes(id))?.id : '') || '';
  state.activeTab = '07';
  state.subTabs.vida = sub;
  state.ui.vidaEditMode = false;
  state.ui.openListId = hit(state.vida.lists, (l) => [l.id]);
  state.ui.openTripId = hit(state.mods?.viagens?.trips, (t) => [t.id, `ida_${t.id}`, `volta_${t.id}`, ...(t.bookings || []).map((b) => `res_${b.id}`)]);
  state.ui.openPersonId = hit(state.vida.people, (p) => [p.id, `presente_${p.id}`, ...(p.dates || []).map((d) => `data_${d.id}`)]);
  state.ui.openPetId = hit(state.mods?.pet?.pets, (p) => [p.id, `${p.id}_niver`, ...(p.health || []).map((h) => `${p.id}_${h.id}`)]);
  playSfx('click');
  saveState();
  render();
  window.scrollTo({ top: 0 });
  if (sub === 'metas' && id) document.getElementById(`meta-${id}`)?.scrollIntoView({ block: 'center' });
}

/** Outras abas do app que a busca também conhece. */
const OTHER_TABS = [
  ['01', 'Hoje', 'sun', 'tarefas rotinas início'], ['04', 'Treino', 'dumbbell', 'academia exercício'], ['02', 'Dieta', 'utensils', 'comida refeição cardápio compras receita'],
  ['08', 'Mente', 'sparkles', 'respiração meditação calma ansiedade'], ['03', 'Estudos', 'book', 'curso matéria flashcards'], ['06', 'Projetos', 'folder', 'ideias etapas'], ['05', 'Cadernos', 'notebook', 'diário notas']
];

/** Tudo o que dá para achar: seções e itens do dono. `act` abre o item depois de chegar na seção. */
function searchIndex() {
  const v = state.vida;
  const mod = (id) => state.mods?.[id] || {};
  const out = [
    ...VIDA_TABS.map((t) => ({ title: t.label, words: VIDA_WORDS[t.id], ico: t.ico, sub: t.id, kind: 'Seção' })),
    { title: 'Pomodoro', words: 'foco cronômetro timer blocos rotina pomodoro ferramentas', ico: 'clock', sub: 'pomodoro', kind: 'Ferramentas' },
    { title: 'Fundos do app', words: 'wallpaper papel de parede fundo criador aparência', ico: 'image', sub: 'fundos', kind: 'Aparência' },
    ...OTHER_TABS.map(([tab, title, ico, words]) => ({ title, words, ico, tab, kind: 'Seção' }))
  ];
  const add = (list, sub, kind, act = '', title = (x) => x.title || x.name, words = () => '') => {
    const ico = VIDA_TABS.find((t) => t.id === sub)?.ico;
    (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object')
      .forEach((x) => out.push({ title: title(x), words: `${kind} ${words(x)}`, ico, sub, kind, act, id: x.id }));
  };
  add(v.people, 'relacoes', 'Pessoa', '', (p) => p.name, (p) => `${p.relation || ''} ${(p.gifts || []).map((g) => g.title).join(' ')}`);
  add(mod('viagens').trips, 'viagens', 'Viagem', '', (t) => t.title, (t) => t.place);
  add(v.events, 'eventos', 'Evento', 'ev-open', (e) => e.title, (e) => `${e.occasion || ''} ${e.placeName || ''}`);
  add(v.lists, 'listas', 'Lista');
  (v.lists || []).forEach((l) => add((l.items || []).map((i) => ({ id: l.id, title: i.text })), 'listas', l.name));
  add(v.goals, 'metas', 'Meta', '', (g) => g.title, (g) => (g.steps || []).map((s) => s.text).join(' '));
  add(v.documents, 'documentos', 'Documento', 'vg-doc-edit', (d) => d.name, (d) => `${d.type || ''} ${d.place || ''}`);
  add(v.mediaItems, 'biblioteca', 'Biblioteca', 'bib-open', (m) => m.title, (m) => m.type);
  add(mod('biblioteca').loans, 'biblioteca', 'Empréstimo', 'bib-loan', (l) => l.title, (l) => l.who);
  add(mod('biblioteca').quotes, 'biblioteca', 'Citação', 'bib-quote', (q) => q.text, (q) => q.book);
  add(state.subs, 'dinheiro', 'Conta');
  add(mod('dinheiro').debts, 'dinheiro', 'Dívida');
  add(mod('dinheiro').wishes, 'dinheiro', 'Desejo');
  add(mod('saude').consults, 'saude', 'Consulta', '', (c) => c.title || c.name || c.who || c.specialty);
  add(mod('saude').exams, 'saude', 'Exame');
  add(mod('casa').chores, 'casa', 'Tarefa da casa', 'casa-chore-edit');
  add(mod('casa').maint, 'casa', 'Manutenção', 'casa-maint-edit');
  add(mod('casa').contacts, 'casa', 'Contato', 'casa-contact-edit', (c) => c.name, (c) => c.what);
  add(mod('casa').measures, 'casa', 'Medida', 'casa-measure-edit');
  add(mod('pet').pets, 'pet', 'Pet', 'pet-pick');
  add(mod('carreira').tasks, 'carreira', 'Entrega', 'carreira-entrega');
  add(mod('carreira').jobs, 'carreira', 'Vaga', 'carreira-vaga', (j) => j.title || j.role || j.company, (j) => j.company);
  (state.diary || []).forEach((d) => out.push({ title: d.title, ico: 'notebook', tab: '05', kind: 'Cadernos', entry: d }));
  (state.projects || []).forEach((p) => out.push({ title: p.title || p.name, ico: 'folder', tab: '06', kind: 'Projeto', project: p.id }));
  return out;
}

function openFound(hit, render) {
  closeModal();
  if (!hit.tab) {
    openSection(hit.sub, hit.id || '', render);
    if (hit.act) handleVidaClick(hit.act, { dataset: { id: hit.id } }, render);
    return;
  }
  state.activeTab = hit.tab;
  if (hit.entry) Object.assign(state.ui, { openDiaryBookId: hit.entry.book, openDiaryEntryId: hit.entry.id, diaryView: 'editor' });
  if (hit.project) state.ui.activeProjectId = hit.project;
  playSfx('click');
  saveState();
  render();
  window.scrollTo({ top: 0 });
}

function openSearchModal(render) {
  const index = searchIndex();
  const quickSections = [
    ...OTHER_TABS.filter(([tab]) => tab !== '01').map(([tab, title, ico]) => ({ title, ico, tab, kind: 'Seção' })),
    ...VIDA_TABS.filter((t) => !isHidden(t.id)).map((t) => ({ title: t.label, ico: t.ico, sub: t.id, kind: 'Vida' }))
  ];
  let hits = [...quickSections];
  const drawQuick = () => `
    <div class="label mb-1">Ir direto para uma seção</div>
    <div class="fill-chips">
      ${quickSections.map((h, i) => `<button type="button" class="fill-chip" data-hit="${i}">${icon(h.ico, 14)}${esc(h.title)}</button>`).join('')}
    </div>`;
  openModal('Buscar', `
    <input class="input" type="search" id="vs-q" placeholder="Pessoa, livro, documento, seção" aria-label="Buscar" autocomplete="off" enterkeyhint="go">
    <div class="vs-out list-stack mt-3" id="vs-out" aria-live="polite">${drawQuick()}</div>`, '', { onClose: () => { hits = []; } });
  const q = document.getElementById('vs-q');
  const out = document.getElementById('vs-out');
  q.addEventListener('input', () => {
    if (!q.value.trim()) {
      hits = [...quickSections];
      out.innerHTML = drawQuick();
      return;
    }
    hits = searchItems(index, q.value);
    out.innerHTML = hits.map((h, i) => `
      <button type="button" class="diet-pick-row" data-hit="${i}">
        <span class="hub-tile-ico" aria-hidden="true">${icon(h.ico, 15)}</span>
        <span class="flex-1" style="min-width:0"><span class="small bold trunc-1" style="display:block">${esc(h.title)}</span><span class="tiny muted trunc-1" style="display:block">${esc(h.kind)}</span></span>
        <span class="dim">${icon('chevronRight', 14)}</span>
      </button>`).join('') || '<p class="small muted">Nada com esse nome.</p>';
  });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && hits[0]) { e.preventDefault(); openFound(hits[0], render); } });
  out.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hit]');
    const hit = btn ? hits[Number(btn.dataset.hit)] : null;
    if (hit) openFound(hit, render);
  });
  q.focus();
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  ...GESTAO_ACTIONS,
  ...BEMESTAR_ACTIONS,
  ...DADOS_ACTIONS,
  ...FUNDOS_ACTIONS,
  'vida-sub': (el, render) => {
    const cur = vidaSub();
    if (el.dataset.sub !== 'hoje' && state.activeTab === '07') {
      if (cur === 'hoje') state.ui.vidaReturnTo = 'vida';
      else if (cur === 'organizacao' || cur === 'extras') state.ui.vidaReturnTo = cur;
    }
    if (el.dataset.sub === 'organizacao' || el.dataset.sub === 'extras') {
      state.ui.vidaReturnTo = 'home';
    }
    openSection(el.dataset.sub, el.dataset.id || '', render);
  },
  'vida-search': (_, render) => { playSfx('click'); openSearchModal(render); },
  'vida-hide': (el, render) => {
    const list = state.ui.hiddenMods || [];
    state.ui.hiddenMods = list.includes(el.dataset.id) ? list.filter((x) => x !== el.dataset.id) : [...list, el.dataset.id];
    playSfx('click');
    saveState();
    render();
  },
  /** Marca ou desmarca uma pendência vinda de um módulo (tela inicial). */
  'day-toggle': (el, render) => {
    const mod = getModule(el.dataset.mod);
    if (!mod?.toggle) return;
    const today = todayISO();
    mod.toggle(el.dataset.id, today);
    if (el.dataset.mod === 'autocuidado') reflectAutocuidadoToRoutines(today);
    haptic('light');
    playSfx('check');
    saveState();
    render();
  },
  'vida-toggle-edit': (_, render) => {
    state.ui.vidaEditMode = !state.ui.vidaEditMode;
    playSfx(state.ui.vidaEditMode ? 'toggle_on' : 'toggle_off');
    haptic('light');
    render();
  },
  'ev-done': (el, render) => {
    const ev = state.vida.events.find(x => x.id === el.dataset.id);
    if (ev) completeEvent(ev, render);
  },
  'ev-filter': (el, render) => {
    state.ui.eventFilter = el.dataset.cat;
    render();
  },
  'ev-open': (el, render) => {
    const ev = state.vida.events.find(x => x.id === el.dataset.id);
    if (ev) openEventDetailModal(ev, render);
  },
  'ev-add': (el, render) => openEventFormModal(null, render, EVENT_MODELS.find((m) => m.id === el?.dataset?.model) || null),
  'ev-edit': (el, render) => openEventFormModal(state.vida.events.find(x => x.id === el.dataset.id), render),
  'ev-del': (el, render) => {
    const ev = state.vida.events.find((x) => x.id === el.dataset.id);
    if (ev) removeEvent(ev, render);
  },
  'ev-discover': (_, render) => openDiscoverModal(render),
  'open-impulse-modal': (_, render) => openImpulseModal(render),
};

export function handleVidaClick(act, el, render) {
  if (dispatchAction(CLICK_ACTIONS, act, el, render)) return true;
  return getModules().some((m) => m.actions?.[act] && dispatchAction(m.actions, act, el, render));
}

export function handleVidaChange(act, el, render) {
  const mod = getModules().find((m) => m.changes?.[act]);
  if (mod) { mod.changes[act](el, render); return true; }
  return false;
}
