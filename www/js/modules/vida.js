import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, diffDaysFromToday, fmtShortDate, fmtFullDateBR, money, toast, toastUndo, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import { icon } from '../icons.js';
import { haptic } from '../services/permissions.js';
import { renderSwipeRow } from '../services/swipe.js';
import {
  hasGeminiKey,
  callGeminiAPI,
  openGeminiWebWithPrompt,
  buildEventPlannerPrompt,
  buildEventPlannerJsonPrompt,
  searchRealPlacesInCity
} from '../services/ai.js';
import {
  fetchAniListUserMedia,
  fetchMalUserFavorites,
  parseTrackerCsv,
  searchMediaCatalogOnline
} from '../services/trackers.js';
import { fetchWeatherForDate } from '../services/weather.js';
import { renderSaudeSection, renderTrackerSection } from './saude.js';
import { renderDadosSection } from './dados.js';
import { playSfx } from '../services/sound.js';
import { renderVidaHeader, renderVidaSummary, vidaEdit, editOnly, isPaidThisMonth, daysUntilDue, dueLabel, monthKey, careStatus } from './vidaShell.js';

const SELF_COLORS = ['#40eac4', '#38bdf8', '#4ade80', '#f59e0b', '#a855f7', '#fb7185'];

const DAILY_REFLECTION_PROMPTS = [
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

const SELF_BLOCK_PRESETS = [
  {
    kind: 'split',
    title: 'Meus Limites Saudáveis',
    color: '#fb7185',
    leftLabel: 'Eu digo SIM para',
    leftItems: ['Pausas reais sem culpa', 'Relações recíprocas e claras', 'Projetos alinhados com minha fase'],
    rightLabel: 'Eu digo NÃO para',
    rightItems: ['Compromissos de última hora por pressão', 'Comparação constante nas redes', 'Viver no modo urgência o dia todo']
  },
  {
    kind: 'chips',
    title: 'Coisas que me trazem paz',
    color: '#38bdf8',
    content: 'Pequenos âncoras sensoriais e momentos simples que regulam meu sistema nervoso.',
    tags: ['Café sem pressa', 'Música boa no fone', 'Quarto organizado', 'Caminhada no fim da tarde', 'Banho quente']
  },
  {
    kind: 'note',
    title: 'Carta para o Eu do Futuro',
    color: '#a855f7',
    content: 'Lembre-se de onde você começou. Dias difíceis não apagam seu progresso — volte para o básico (água, sono, 1 passo pequeno) e siga em frente com gentileza.'
  },
  {
    kind: 'split',
    title: 'Sinais de Alerta Emocional',
    color: '#f59e0b',
    leftLabel: 'Sinais de que estou saturando',
    leftItems: ['Irritabilidade por detalhes pequenos', 'Adiar até coisas simples', 'Vontade de sumir / rolar feed sem parar'],
    rightLabel: 'Primeiros socorros',
    rightItems: ['Ativar Modo Lite hoje', 'Comer bem + beber água + dormir cedo', 'Conversar com alguém de confiança ou escrever nos Cadernos']
  }
];

function getDailyReflectionPrompt() {
  const iso = todayISO();
  const seed = iso.split('-').reduce((a, b) => a + Number(b), 0);
  return DAILY_REFLECTION_PROMPTS[seed % DAILY_REFLECTION_PROMPTS.length];
}

const EVENT_OCCASIONS = ['Encontro', 'Amigos', 'Família', 'Aniversário', 'Presente', 'Outro'];
const EVENT_TYPES = ['Passeio', 'Jantar', 'Presente', 'Viagem', 'Surpresa', 'Evento'];
const EVENT_STATUSES = ['Ideia', 'Planejando', 'Confirmado', 'Feito'];

const MEDIA_TYPES = ['Todos', 'Filme', 'Série', 'Anime', 'Mangá', 'Livro', 'Jogo'];
const MEDIA_STATUSES = ['Todos', 'Consumindo', 'Na fila', 'Concluído', 'Pausado'];

const DEFAULT_LEADER_CHECKLIST = [
  'Confirmar horário de funcionamento e endereço no Google Maps',
  'Fazer reserva ou checar fila/ingressos com antecedência',
  'Definir transporte, rota e estacionamento',
  'Ter um Plano B pronto caso chova ou esteja lotado',
  'Confirmar horário com quem vai junto'
];

function buildMapsHref(ev) {
  const saved = safeHref(ev.mapsUrl);
  if (saved) return saved;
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
      currentBox.innerHTML = `<div class="tiny muted">🌤️ ${esc(wx.message)}</div>`;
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
  return renderVidaSummary({ reflectionPrompt: getDailyReflectionPrompt() });
}

/* -------------------- SUB-ABA: QUADRO PERSONALIZÁVEL DE AUTOCONHECIMENTO -------------------- */
function renderAutoconhecimentoSubTab() {
  const blocks = state.vida.selfKnowledge || [];
  const prompt = getDailyReflectionPrompt();
  const log = state.vida.selfReflectionLog || [];
  const todayAns = log.find(x => x.date === todayISO());

  return `
    <section class="panel panel-hero">
      ${renderVidaHeader('autoconhecimento')}

      <!-- PERGUNTA DE REFLEXÃO DO DIA -->
      <div class="card col mb-3" style="border-color:var(--primary-line);background:var(--primary-soft);gap:8px">
        <div class="between">
          <span class="tiny mono primary bold">PERGUNTA DE REFLEXÃO DE HOJE</span>
          <span class="tiny muted mono">${fmtShortDate(todayISO())}</span>
        </div>
        <div class="small bold" style="font-size:14px">${esc(prompt)}</div>
        ${todayAns ? `
          <div class="small muted" style="padding:8px 10px;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);white-space:pre-line">${esc(todayAns.answer)}</div>
          <div class="row-wrap">
            <button type="button" class="btn btn-xs btn-ghost" data-action="sk-answer-prompt">Editar</button>
          </div>
        ` : `
          <div class="row-wrap">
            <button type="button" class="btn btn-xs btn-primary" data-action="sk-answer-prompt">Responder</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="sk-prompt-to-diary">Cadernos →</button>
          </div>
        `}
      </div>

      <!-- BLOCOS PERSONALIZÁVEIS -->
      <div class="between mb-2">
        <span class="label mb-0">Meu quadro</span>
        ${vidaEdit() ? `
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-xs btn-ghost" data-action="sk-presets">Modelos</button>
            <button type="button" class="btn btn-xs btn-primary" data-action="sk-add">+ Bloco</button>
          </div>` : ''}
      </div>
      <div class="grid-2">
        ${blocks.map((blk, idx) => {
          const color = blk.color || SELF_COLORS[idx % SELF_COLORS.length];
          return `
            <article class="card col" style="gap:10px;border-top:2px solid ${esc(color)}">
              <div class="between">
                <div class="row" style="gap:7px">
                  <span style="width:9px;height:9px;border-radius:2px;background:${esc(color)};display:inline-block;flex-shrink:0"></span>
                  <strong class="small">${esc(blk.title)}</strong>
                </div>
                ${vidaEdit() ? `
                <div class="row" style="gap:2px;flex-shrink:0">
                  <button type="button" class="btn btn-icon" data-action="sk-move" data-id="${esc(blk.id)}" data-dir="-1" aria-label="Subir ${esc(blk.title)}" ${idx === 0 ? 'disabled' : ''}>${icon('chevronUp', 14)}</button>
                  <button type="button" class="btn btn-icon" data-action="sk-move" data-id="${esc(blk.id)}" data-dir="1" aria-label="Descer ${esc(blk.title)}" ${idx === blocks.length - 1 ? 'disabled' : ''}>${icon('chevronDown', 14)}</button>
                  <button type="button" class="btn btn-icon" data-action="sk-edit" data-id="${esc(blk.id)}" aria-label="Editar ${esc(blk.title)}">${icon('edit', 13)}</button>
                  <button type="button" class="btn btn-icon danger" data-action="sk-del" data-id="${esc(blk.id)}" aria-label="Excluir ${esc(blk.title)}">${icon('trash', 13)}</button>
                </div>` : ''}
              </div>

              ${blk.kind === 'mantra' ? `
                <blockquote style="margin:4px 0;padding:12px 14px;border-left:3px solid ${esc(color)};background:color-mix(in srgb, ${esc(color)} 8%, var(--bg));font-size:14px;line-height:1.55;font-weight:500">
                  “${esc(blk.content)}”
                </blockquote>
              ` : ''}

              ${blk.kind === 'chips' ? `
                ${blk.content ? `<p class="tiny muted">${esc(blk.content)}</p>` : ''}
                <div class="row-wrap" style="gap:6px">
                  ${(blk.tags || []).map(tag => `
                    <span class="badge" style="border-color:color-mix(in srgb, ${esc(color)} 55%, var(--border));color:var(--text);background:color-mix(in srgb, ${esc(color)} 12%, transparent);padding:4px 9px;font-size:11px">${esc(tag)}</span>
                  `).join('') || `<span class="tiny dim">Edite para adicionar tags/itens.</span>`}
                </div>
              ` : ''}

              ${blk.kind === 'split' ? `
                <div class="grid-2" style="gap:8px">
                  <div style="padding:8px 10px;background:var(--bg);border:1px solid var(--border-soft);border-radius:var(--radius-sm)">
                    <div class="tiny mono bold row" style="gap:6px;margin-bottom:5px"><span style="width:7px;height:7px;border-radius:2px;background:${esc(color)};flex-shrink:0"></span>${esc(blk.leftLabel || 'Lado A')}</div>
                    <ul class="tiny muted" style="padding-left:15px;line-height:1.55;margin:0">
                      ${(blk.leftItems || []).map(it => `<li>${esc(it)}</li>`).join('') || `<li>—</li>`}
                    </ul>
                  </div>
                  <div style="padding:8px 10px;background:var(--bg);border:1px solid var(--border-soft);border-radius:var(--radius-sm)">
                    <div class="tiny mono bold amber" style="margin-bottom:5px">${esc(blk.rightLabel || 'Lado B')}</div>
                    <ul class="tiny muted" style="padding-left:15px;line-height:1.55;margin:0">
                      ${(blk.rightItems || []).map(it => `<li>${esc(it)}</li>`).join('') || `<li>—</li>`}
                    </ul>
                  </div>
                </div>
              ` : ''}

              ${blk.kind === 'note' ? `
                <div class="small muted" style="white-space:pre-line;line-height:1.6">${esc(blk.content || 'Escreva suas reflexões aqui.')}</div>
              ` : ''}
            </article>
          `;
        }).join('') || `<div class="empty-state-box" style="grid-column:1/-1"><div class="empty-state-title">Quadro vazio</div><div class="tiny muted">Toque no lápis e adicione blocos ou modelos prontos.</div></div>`}
      </div>

      ${log.length > 1 ? `
        <details class="card mt-3">
          <summary class="tiny mono muted bold" style="cursor:pointer">HISTÓRICO DE REFLEXÕES (${log.length})</summary>
          <div class="col mt-2" style="gap:6px">
            ${log.slice(0, 8).map(entry => `
              <div style="padding:8px 10px;border-left:2px solid var(--primary);background:var(--bg)">
                <div class="tiny mono muted">${fmtShortDate(entry.date)} · ${esc(entry.prompt)}</div>
                <div class="small mt-1" style="white-space:pre-line">${esc(entry.answer)}</div>
              </div>
            `).join('')}
          </div>
        </details>
      ` : ''}
    </section>
  `;
}

function openSelfBlockModal(blk, render) {
  const curKind = blk?.kind || 'chips';
  const curColor = blk?.color || SELF_COLORS[0];

  openModal(
    blk ? 'Editar Bloco de Autoconhecimento' : 'Novo Bloco de Autoconhecimento',
    `
      <div class="col">
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Título do Bloco</label>
            <input class="input" id="sk-title" value="${esc(blk?.title || '')}" placeholder="Ex: Meus Valores, O que me acalma">
          </div>
          <div class="field mb-0">
            <label class="label">Formato</label>
            <select class="select" id="sk-kind">
              <option value="chips" ${curKind === 'chips' ? 'selected' : ''}>Tags / Chips (Valores, Forças)</option>
              <option value="split" ${curKind === 'split' ? 'selected' : ''}>Dois Lados (Recarrega vs Drena)</option>
              <option value="mantra" ${curKind === 'mantra' ? 'selected' : ''}>Mantra / Citação Destaque</option>
              <option value="note" ${curKind === 'note' ? 'selected' : ''}>Nota / Carta Livre</option>
            </select>
          </div>
        </div>

        <div class="row" style="gap:6px;align-items:center">
          <span class="tiny dim">Cor:</span>
          <input type="hidden" id="sk-color" value="${esc(curColor)}">
          ${SELF_COLORS.map(c => `
            <button type="button" class="sk-color-pick" data-col="${esc(c)}" style="width:20px;height:20px;border-radius:3px;background:${esc(c)};border:${curColor === c ? '2px solid #fff' : '1px solid var(--border-hi)'};cursor:pointer;padding:0"></button>
          `).join('')}
        </div>

        <div id="sk-box-content" class="field mb-0 ${curKind === 'split' ? 'hidden' : ''}">
          <label class="label">${curKind === 'chips' ? 'Descrição curta (opcional)' : 'Texto / Mantra'}</label>
          <textarea class="textarea" id="sk-content" placeholder="Escreva aqui...">${esc(blk?.content || '')}</textarea>
        </div>

        <div id="sk-box-tags" class="field mb-0 ${curKind === 'chips' ? '' : 'hidden'}">
          <label class="label">Itens / Tags (separados por vírgula)</label>
          <input class="input" id="sk-tags" value="${esc((blk?.tags || []).join(', '))}" placeholder="Ex: Autonomia, Curiosidade, Saúde, Presença">
        </div>

        <div id="sk-box-split" class="grid-2 ${curKind === 'split' ? '' : 'hidden'}">
          <div class="col" style="gap:6px">
            <input class="input" id="sk-ll" value="${esc(blk?.leftLabel || 'O que me faz bem')}" placeholder="Título lado esquerdo">
            <textarea class="textarea" id="sk-li" placeholder="1 item por linha">${esc((blk?.leftItems || []).join('\n'))}</textarea>
          </div>
          <div class="col" style="gap:6px">
            <input class="input" id="sk-rl" value="${esc(blk?.rightLabel || 'O que me drena')}" placeholder="Título lado direito">
            <textarea class="textarea" id="sk-ri" placeholder="1 item por linha">${esc((blk?.rightItems || []).join('\n'))}</textarea>
          </div>
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="sk-save">Salvar Bloco</button>
    `
  );

  const kindSel = document.getElementById('sk-kind');
  const syncBoxes = () => {
    const k = kindSel.value;
    document.getElementById('sk-box-content').classList.toggle('hidden', k === 'split');
    document.getElementById('sk-box-tags').classList.toggle('hidden', k !== 'chips');
    document.getElementById('sk-box-split').classList.toggle('hidden', k !== 'split');
  };
  kindSel.onchange = syncBoxes;

  document.querySelectorAll('.sk-color-pick').forEach(btn => {
    btn.onclick = () => {
      document.getElementById('sk-color').value = btn.dataset.col;
      document.querySelectorAll('.sk-color-pick').forEach(b => { b.style.border = b === btn ? '2px solid #fff' : '1px solid var(--border-hi)'; });
    };
  });

  document.getElementById('sk-save').onclick = () => {
    const title = document.getElementById('sk-title').value.trim();
    if (!title) return toast('Informe o título do bloco.', 'amber');
    const kind = kindSel.value;
    const payload = {
      kind,
      title,
      color: document.getElementById('sk-color').value || SELF_COLORS[0],
      content: document.getElementById('sk-content').value.trim(),
      tags: document.getElementById('sk-tags').value.split(',').map(s => s.trim()).filter(Boolean),
      leftLabel: document.getElementById('sk-ll').value.trim(),
      leftItems: document.getElementById('sk-li').value.split('\n').map(s => s.trim()).filter(Boolean),
      rightLabel: document.getElementById('sk-rl').value.trim(),
      rightItems: document.getElementById('sk-ri').value.split('\n').map(s => s.trim()).filter(Boolean)
    };
    state.vida.selfKnowledge = state.vida.selfKnowledge || [];
    if (blk) Object.assign(blk, payload);
    else state.vida.selfKnowledge.push({ id: uid('sk'), ...payload });
    playSfx('pop');
    saveState();
    closeModal();
    render();
    toast('Bloco salvo no seu quadro!', 'emerald');
  };
}

function openSelfPresetsModal(render) {
  openModal(
    'Ideias de Blocos para seu Quadro',
    `
      <div class="col">
        ${SELF_BLOCK_PRESETS.map((p, i) => `
          <div class="card between" style="border-left:3px solid ${esc(p.color)}">
            <div>
              <div class="small bold">${esc(p.title)}</div>
              <div class="tiny dim">${p.kind === 'split' ? `${p.leftLabel} vs ${p.rightLabel}` : (p.content || p.tags?.join(', '))}</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-sk-add-preset="${i}">+ Adicionar</button>
          </div>
        `).join('')}
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );

  document.querySelectorAll('[data-sk-add-preset]').forEach(btn => {
    btn.onclick = () => {
      const preset = SELF_BLOCK_PRESETS[Number(btn.dataset.skAddPreset)];
      if (!preset) return;
      state.vida.selfKnowledge = state.vida.selfKnowledge || [];
      state.vida.selfKnowledge.push({ id: uid('sk'), content: '', tags: [], leftLabel: '', leftItems: [], rightLabel: '', rightItems: [], ...structuredClone(preset) });
      playSfx('pop');
      saveState();
      closeModal();
      render();
      toast(`"${preset.title}" adicionado!`, 'emerald');
    };
  });
}

function openAnswerPromptModal(render) {
  const today = todayISO();
  const prompt = getDailyReflectionPrompt();
  state.vida.selfReflectionLog = state.vida.selfReflectionLog || [];
  const existing = state.vida.selfReflectionLog.find(x => x.date === today);

  openModal(
    'Reflexão de Hoje',
    `
      <div class="col">
        <div class="small bold primary">${esc(prompt)}</div>
        <textarea class="textarea" style="min-height:130px" id="sk-prompt-ans" placeholder="Escreva sem filtro — ninguém julga aqui...">${esc(existing?.answer || '')}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="sk-prompt-save">Salvar Reflexão</button>
    `
  );

  document.getElementById('sk-prompt-save').onclick = () => {
    const answer = document.getElementById('sk-prompt-ans').value.trim();
    if (!answer) return;
    if (existing) existing.answer = answer;
    else state.vida.selfReflectionLog.unshift({ id: uid('sr'), date: today, prompt, answer });
    playSfx('check');
    saveState();
    closeModal();
    render();
    toast('Reflexão registrada!', 'emerald');
  };
}

/* -------------------- SUB-ABA 1: EVENTOS & PRESENTES (LIMPO + SWIPE) -------------------- */
function renderEventRow(ev) {
  const done = ev.status === 'Feito';
  let countdown = '';
  if (ev.date && !done) {
    const diff = -diffDaysFromToday(ev.date);
    if (diff === 0) countdown = 'Hoje';
    else if (diff === 1) countdown = 'Amanhã';
    else if (diff > 1 && diff <= 30) countdown = `em ${diff}d`;
  }
  const metaParts = [
    ev.date ? `<span class="primary">${fmtShortDate(ev.date)}${ev.time ? ` ${ev.time}` : ''}</span>` : '',
    countdown ? `<span class="amber">${countdown}</span>` : '',
    `<span>${esc(ev.occasion || 'Plano')}</span>`,
    ev.status && ev.status !== 'Feito' ? `<span class="dim">${esc(ev.status)}</span>` : '',
    ev.placeName ? `<span class="dim">${esc(ev.placeName)}</span>` : ''
  ].filter(Boolean).join('<span class="meta-sep">·</span>');
  const checklist = ev.checklist || [];
  const ckDone = checklist.filter((c) => c.done).length;

  return renderSwipeRow({
    id: ev.id,
    cls: done ? 'is-done' : '',
    surfaceAttrs: `data-action="${vidaEdit() ? 'ev-edit' : 'ev-open'}" data-id="${esc(ev.id)}" role="button" tabindex="0"`,
    titleHtml: esc(ev.title),
    metaHtml: metaParts,
    trailingHtml: `${checklist.length ? `<span class="tiny mono dim">${ckDone}/${checklist.length}</span>` : ''}${Number(ev.budget) ? `<span class="tiny mono">${money(ev.budget)}</span>` : ''}${vidaEdit() ? `<button type="button" class="btn btn-icon danger" data-action="ev-del" data-id="${esc(ev.id)}" aria-label="Apagar ${esc(ev.title)}">${icon('trash', 13)}</button>` : `<span class="dim">${icon('chevronRight', 14)}</span>`}`,
    rightSwipe: done ? null : { label: 'Feito', ico: 'check', tone: 'accent', action: 'ev-done', attrs: { id: ev.id } },
    leftActions: editOnly([
      { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'ev-edit', attrs: { id: ev.id } },
      { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'ev-del', attrs: { id: ev.id } }
    ]),
    showDesktopMore: false
  });
}

function renderEventosSubTab() {
  const filter = state.ui.eventFilter || 'Todos';
  const today = todayISO();
  const events = (state.vida.events || []).filter(ev => filter === 'Todos' || ev.occasion === filter || ev.type === filter);
  const upcoming = events.filter((e) => e.status !== 'Feito' && e.date && e.date >= today).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const ideas = events.filter((e) => e.status !== 'Feito' && !e.date);
  const past = events.filter((e) => e.status === 'Feito' || (e.date && e.date < today)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const group = (title, list, hint = '') => list.length ? `
    <div class="col mb-3" style="gap:6px">
      <div class="between"><span class="label mb-0">${title}</span><span class="tiny muted">${list.length}</span></div>
      ${hint ? `<div class="tiny muted">${hint}</div>` : ''}
      <div class="list-stack">${list.map(renderEventRow).join('')}</div>
    </div>` : '';

  return `
    <section class="panel">
      ${renderVidaHeader('eventos', { actions: `<button type="button" class="btn btn-icon" data-action="ev-ai-discover" aria-label="Descobrir lugares e ideias" title="Descobrir">${icon('sparkles', 15)}</button>` })}

      <div class="between mb-3" style="gap:8px">
        <div class="notes-tags-strip flex-1" style="margin:0">
          ${['Todos', 'Encontro', 'Amigos', 'Família', 'Presente', 'Viagem'].map(cat => `
            <button type="button" class="notes-tag-pill ${filter === cat ? 'active' : ''}" data-action="ev-filter" data-cat="${cat}" aria-pressed="${filter === cat}">${cat}</button>
          `).join('')}
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="ev-add" style="flex-shrink:0">+ Plano</button>
      </div>

      ${group('Próximos', upcoming)}
      ${group('Ideias sem data', ideas)}
      ${past.length ? `
        <details class="vida-details">
          <summary><span class="label mb-0">Feitos e passados</span><span class="tiny muted">${past.length}</span></summary>
          <div class="list-stack mt-2">${past.map(renderEventRow).join('')}</div>
        </details>` : ''}
      ${!events.length ? `
        <div class="empty-state-box">
          <div class="empty-state-title">Nenhum plano${filter !== 'Todos' ? ` em ${esc(filter)}` : ''}</div>
          <div class="tiny muted">Encontros, aniversários, presentes e viagens. Use ✦ para descobrir lugares.</div>
        </div>` : ''}
    </section>
  `;
}

/* -------------------- SUB-ABA 2: ESTANTES (LETTERBOXD / SOFA STYLE) -------------------- */
function renderEstantesSubTab() {
  const typeFilter = state.ui.shelfTypeFilter || 'Todos';
  const statusFilter = state.ui.shelfStatusFilter || 'Todos';
  const items = state.vida.mediaItems || [];
  const filtered = items.filter(it =>
    (typeFilter === 'Todos' || it.type === typeFilter) &&
    (statusFilter === 'Todos' || it.status === statusFilter)
  );

  const consumingList = items.filter(i => i.status === 'Consumindo');
  const consumingCount = consumingList.length;
  return `
    <section class="panel page-shelf-gallery">
      ${renderVidaHeader('estantes', { actions: `<button type="button" class="btn btn-icon" data-action="open-trackers-modal" aria-label="Importar do Letterboxd, AniList ou MyAnimeList e links" title="Importar e links">${icon('refresh', 15)}</button>` })}
      <div class="row mb-3" style="gap:8px">
        <div class="tiny muted flex-1">${items.length} ${items.length === 1 ? 'item' : 'itens'} · ${items.filter(i => i.status === 'Concluído').length} concluídos</div>
        <button type="button" class="btn btn-sm btn-primary" data-action="media-search-add">${icon('search', 13)} Adicionar</button>
      </div>

      ${consumingList.length && typeFilter === 'Todos' && statusFilter === 'Todos' ? `
        <div class="mb-4">
          <div class="notes-group-head"><span class="primary">Em andamento agora</span><span class="dim">${consumingCount}</span></div>
          <div class="shelf-now-strip">
            ${consumingList.slice(0, 6).map(item => {
              const cover = safeHref(item.coverUrl);
              const pct = item.total > 0 ? Math.min(100, Math.round((item.progress / item.total) * 100)) : 25;
              return `
                <button type="button" class="shelf-now-card" data-action="media-sheet" data-id="${esc(item.id)}">
                  ${cover ? `<img src="${esc(cover)}" alt="" class="shelf-now-thumb" loading="lazy">` : `<span class="shelf-now-thumb shelf-now-ph">${esc(item.type.slice(0, 3))}</span>`}
                  <div class="col flex-1" style="gap:3px;min-width:0;text-align:left">
                    <div class="tiny bold" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(item.title)}</div>
                    <div class="tiny mono dim">${item.progress || 0}${item.total ? `/${item.total}` : ''} ${esc(item.unit || '')}</div>
                    <div class="prog" style="height:3px"><i style="width:${pct}%"></i></div>
                  </div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}


      <div class="notes-tags-strip mb-2">
        ${MEDIA_TYPES.map(t => {
          const n = t === 'Todos' ? items.length : items.filter(i => i.type === t).length;
          return t !== 'Todos' && !n ? '' : `<button type="button" class="notes-tag-pill ${typeFilter === t ? 'active' : ''}" data-action="media-type-filter" data-type="${t}" aria-pressed="${typeFilter === t}">${t}${t !== 'Todos' ? ` <span class="dim">${n}</span>` : ''}</button>`;
        }).join('')}
      </div>

      <div class="notes-tags-strip mb-3" aria-label="Status">
        ${MEDIA_STATUSES.map(st => `
          <button type="button" class="notes-tag-pill ${statusFilter === st ? 'active' : ''}" data-action="media-status-filter" data-status="${st}" aria-pressed="${statusFilter === st}">${st === 'Todos' ? 'Qualquer status' : st}</button>
        `).join('')}
      </div>

      <div class="shelf-grid shelf-grid-clean">
        ${filtered.map(item => {
          const cover = safeHref(item.coverUrl);
          const pct = item.total > 0
            ? Math.min(100, Math.round((item.progress / item.total) * 100))
            : (item.status === 'Concluído' ? 100 : 0);
          const progText = item.total > 0
            ? `${item.progress}/${item.total}`
            : (item.progress > 0 ? `${item.progress} ${item.unit || ''}` : item.status);

          return `
            <button type="button" class="shelf-card shelf-poster-btn ${item.status === 'Concluído' ? 'done' : ''}" data-action="media-sheet" data-id="${esc(item.id)}" aria-label="${esc(item.title)}">
              <div class="shelf-poster">
                ${cover ? `<img src="${esc(cover)}" alt="${esc(item.title)}" loading="lazy" onerror="this.style.display='none'">` : ''}
                <div class="shelf-poster-fallback" data-type="${esc(item.type)}">
                  <span class="shelf-poster-ico" aria-hidden="true">${icon(({ Filme: 'play', Série: 'layers', Anime: 'star', Mangá: 'book', Livro: 'book', Jogo: 'target' })[item.type] || 'book', 22)}</span>
                  <span class="mono tiny primary">${esc(item.type)}</span>
                  <strong class="shelf-poster-title">${esc(item.title)}</strong>
                </div>
                ${item.tracked ? `<span class="shelf-rating-pill" style="left:6px;right:auto;background:var(--primary);color:var(--primary-ink)" title="Rastreando em Hoje">${icon('bell', 11)}</span>` : ''}
                ${item.rating > 0 ? `<span class="shelf-rating-pill">★ ${item.rating}</span>` : ''}
                ${pct > 0 ? `<div class="shelf-prog"><i style="width:${pct}%"></i></div>` : ''}
              </div>
              <div class="shelf-caption">
                <div class="shelf-title">${esc(item.title)}</div>
                <div class="tiny mono dim">${esc(progText)}</div>
              </div>
            </button>
          `;
        }).join('') || `
          <div class="empty-state-box" style="grid-column:1/-1">
            <div class="empty-state-title">Estante vazia</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="media-search-add">Buscar</button>
          </div>
        `}
      </div>
    </section>
  `;
}

function openMediaQuickSheet(itemId, render) {
  const item = (state.vida.mediaItems || []).find(x => x.id === itemId);
  if (!item) return;
  const cover = safeHref(item.coverUrl);
  const href = safeHref(item.url);
  const statuses = MEDIA_STATUSES.slice(1);

  openModal(
    item.title,
    `
      <div class="col" style="gap:14px">
        <div class="row" style="gap:12px;align-items:flex-start">
          ${cover ? `<img src="${esc(cover)}" alt="" class="media-cover">` : ''}
          <div class="col flex-1" style="gap:6px;min-width:0">
            <span class="tiny mono primary">${esc(item.type)}</span>
            <div class="small bold">${esc(item.title)}</div>
            <div class="tiny muted">${item.total > 0 ? `${item.progress || 0} de ${item.total} ${esc(item.unit || '')}` : `${item.progress || 0} ${esc(item.unit || '')} · ${esc(item.status)}`}</div>
          </div>
        </div>

        <div>
          <div class="label">Status</div>
          <div class="notes-tags-strip">
            ${statuses.map(st => `
              <button type="button" class="notes-tag-pill ${item.status === st ? 'active' : ''}" data-ms-status="${esc(st)}">${esc(st)}</button>
            `).join('')}
          </div>
        </div>

        <div class="between" style="padding:10px 12px;background:var(--surface-2);border-radius:var(--radius-md)">
          <div class="small bold">Rastrear em Hoje</div>
          <button type="button" class="btn btn-xs ${item.tracked ? 'btn-cyan' : 'btn-ghost'}" id="ms-track" aria-pressed="${!!item.tracked}">${icon('bell', 13)} ${item.tracked ? 'Ativo' : 'Rastrear'}</button>
        </div>

        <div class="between" style="padding:10px 12px;background:var(--surface-2);border-radius:var(--radius-md)">
          <div>
            <div class="tiny mono dim">PROGRESSO</div>
            <div class="small bold mono">${item.progress || 0}${item.total ? ` / ${item.total}` : ''} ${esc(item.unit || '')}</div>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn btn-sm btn-ghost" id="ms-dec">−1</button>
            <button type="button" class="btn btn-sm btn-primary" id="ms-inc">+1</button>
          </div>
        </div>

        <div>
          <div class="label">Avaliação</div>
          <div class="row" style="gap:6px">
            ${[1, 2, 3, 4, 5].map(n => `
              <button type="button" class="btn btn-xs ${Number(item.rating) === n ? 'btn-amber' : 'btn-ghost'}" style="flex:1" data-ms-rate="${n}">★ ${n}</button>
            `).join('')}
          </div>
        </div>
      </div>
    `,
    `
      ${href ? `<a class="btn btn-xs btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Link ↗</a>` : ''}
      ${vidaEdit() ? `<button type="button" class="btn btn-xs btn-rose" id="ms-del">Apagar</button>
      <button type="button" class="btn btn-sm btn-ghost" id="ms-edit">Editar</button>` : '<button type="button" class="btn btn-sm btn-primary" data-action="close-modal">Fechar</button>'}
    `,
    { noAutoFocus: true }
  );

  document.querySelectorAll('[data-ms-status]').forEach(btn => {
    btn.onclick = () => {
      item.status = btn.dataset.msStatus;
      if (item.status === 'Concluído' && item.total > 0) item.progress = item.total;
      haptic('light');
      saveState();
      render();
      openMediaQuickSheet(item.id, render);
    };
  });

  const stepProgress = (delta) => {
    item.progress = Math.max(0, (Number(item.progress) || 0) + delta);
    if (delta > 0 && item.status === 'Na fila') item.status = 'Consumindo';
    if (item.total > 0 && item.progress >= item.total) {
      item.progress = item.total;
      item.status = 'Concluído';
    }
    haptic('light');
    saveState();
    render();
    openMediaQuickSheet(item.id, render);
  };
  document.getElementById('ms-dec').onclick = () => stepProgress(-1);
  document.getElementById('ms-inc').onclick = () => stepProgress(1);
  const trackBtn = document.getElementById('ms-track');
  if (trackBtn) {
    trackBtn.onclick = () => {
      item.tracked = !item.tracked;
      haptic('light');
      playSfx('click');
      saveState();
      render();
      toast(item.tracked ? `"${item.title}" rastreado em Hoje → Tarefas` : `"${item.title}" silenciado em Hoje`, item.tracked ? 'emerald' : '');
      openMediaQuickSheet(item.id, render);
    };
  }

  document.querySelectorAll('[data-ms-rate]').forEach(btn => {
    btn.onclick = () => {
      const r = Number(btn.dataset.msRate);
      item.rating = Number(item.rating) === r ? 0 : r;
      haptic('light');
      saveState();
      render();
      openMediaQuickSheet(item.id, render);
    };
  });

  const editBtn = document.getElementById('ms-edit');
  if (editBtn) editBtn.onclick = () => openMediaModal(item, render);
  const delBtn = document.getElementById('ms-del');
  if (delBtn) delBtn.onclick = () => {
    const idx = state.vida.mediaItems.findIndex(x => x.id === item.id);
    if (idx < 0) return;
    const [removed] = state.vida.mediaItems.splice(idx, 1);
    haptic('warning');
    saveState();
    closeModal();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      state.vida.mediaItems.splice(Math.min(idx, state.vida.mediaItems.length), 0, removed);
      saveState();
      render();
    });
  };
}

/* -------------------- SUB-ABA 3: FINANÇAS (BOBBY STYLE + SWIPE) -------------------- */
function renderFinancasSubTab() {
  const activeSubs = state.subs.filter(sub => sub.using);
  const monthlyTotal = activeSubs.reduce((sum, sub) => sum + (Number(sub.price) || 0), 0);
  const paidTotal = activeSubs.filter(isPaidThisMonth).reduce((sum, sub) => sum + (Number(sub.price) || 0), 0);
  const totalSaved = state.impulseHistory.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);
  const pct = monthlyTotal ? Math.round((paidTotal / monthlyTotal) * 100) : 0;
  const sorted = [...activeSubs].sort((x, y) => (isPaidThisMonth(x) - isPaidThisMonth(y)) || (daysUntilDue(x) - daysUntilDue(y)));
  const paused = state.subs.filter(sub => !sub.using);
  const monthName = new Date(`${todayISO()}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long' });

  const row = (sub) => {
    const paid = isPaidThisMonth(sub);
    const d = daysUntilDue(sub);
    const tone = paid ? 'primary' : d <= 3 ? 'amber' : 'dim';
    return renderSwipeRow({
      id: sub.id,
      cls: paid || !sub.using ? 'is-done' : '',
      surfaceAttrs: vidaEdit() ? `data-action="sub-edit" data-id="${esc(sub.id)}" role="button" tabindex="0"` : (sub.using ? `data-action="sub-paid" data-id="${esc(sub.id)}" role="button" tabindex="0" aria-pressed="${paid}"` : ''),
      leadingHtml: sub.using && !vidaEdit() ? `<span class="chk ${paid ? 'on' : ''}" aria-hidden="true">${paid ? '✓' : ''}</span>` : '',
      titleHtml: esc(sub.name),
      metaHtml: sub.using
        ? `<span class="${tone}">${paid ? 'Paga' : dueLabel(d)}</span><span class="meta-sep">·</span><span>Dia ${sub.day}</span>${sub.category ? `<span class="meta-sep">·</span><span>${esc(sub.category)}</span>` : ''}`
        : `<span class="amber">Pausada</span>${sub.category ? `<span class="meta-sep">·</span><span>${esc(sub.category)}</span>` : ''}`,
      trailingHtml: `<strong class="mono ${sub.using ? '' : 'dim'}" style="font-variant-numeric:tabular-nums">${money(sub.price)}</strong>${vidaEdit() ? `<button type="button" class="btn btn-xs btn-ghost" data-action="sub-toggle" data-id="${esc(sub.id)}">${sub.using ? 'Pausar' : 'Ativar'}</button>` : ''}`,
      rightSwipe: sub.using && !vidaEdit() ? { label: paid ? 'Desfazer' : 'Paga', ico: 'check', tone: 'accent', action: 'sub-paid', attrs: { id: sub.id } } : null,
      leftActions: editOnly([
        { label: 'Editar', ico: 'edit', tone: 'neutral', action: 'sub-edit', attrs: { id: sub.id } },
        { label: 'Apagar', ico: 'trash', tone: 'danger', action: 'sub-del', attrs: { id: sub.id } }
      ])
    });
  };

  return `
    <section class="panel page-bobby-panel">
      ${renderVidaHeader('financas')}
      <div class="bobby-hero mb-3">
        <div class="between">
          <span class="tiny mono dim">CONTAS FIXAS · ${esc(monthName.toUpperCase())}</span>
          <span class="tiny mono ${pct === 100 ? 'primary' : 'muted'}">${pct}% pago</span>
        </div>
        <div class="bobby-total mono primary">${money(monthlyTotal)}<span class="tiny muted">/mês</span></div>
        <div class="prog mt-1"><i style="width:${pct}%"></i></div>
        <div class="tiny mono dim mt-1">${money(paidTotal)} pago · ${money(monthlyTotal - paidTotal)} a pagar · ${money(monthlyTotal * 12)}/ano</div>
      </div>

      <div class="between mb-2">
        <span class="label mb-0">Vencimentos</span>
        ${vidaEdit() ? '<button type="button" class="btn btn-xs btn-primary" data-action="sub-add">+ Conta</button>' : '<span class="tiny muted">Toque para marcar como paga</span>'}
      </div>
      <div class="list-stack">
        ${sorted.map(row).join('') || `
          <div class="empty-state-box">
            <div class="empty-state-title">Nenhuma conta fixa</div>
            <div class="tiny muted">Assinaturas, aluguel, internet… Veja quanto sai por mês e marque o que já pagou.</div>
            <button type="button" class="btn btn-sm btn-primary mt-2" data-action="sub-add">+ Conta</button>
          </div>`}
      </div>
      ${paused.length ? `
        <details class="vida-details mt-3">
          <summary><span class="label mb-0">Pausadas</span><span class="tiny muted">${paused.length} · economia de ${money(paused.reduce((n, x) => n + (Number(x.price) || 0), 0))}/mês</span></summary>
          <div class="list-stack mt-2">${paused.map(row).join('')}</div>
        </details>` : ''}
    </section>

    <section class="panel">
      <div class="between mb-2">
        <div class="row" style="gap:8px">
          <div class="sec-title">Freio de impulso</div>
          ${totalSaved ? `<span class="badge badge-cyan">${money(totalSaved)} poupados</span>` : ''}
        </div>
        <button type="button" class="btn btn-sm btn-rose" data-action="open-impulse-modal">${icon('shield', 13)} Usar freio</button>
      </div>
      <p class="tiny muted mb-2">Antes de uma compra por impulso, use o freio: espere, pense e registre o que deixou de gastar.</p>
      <div class="list-stack">
        ${state.impulseHistory.map(entry => renderSwipeRow({
          id: entry.id,
          titleHtml: esc(entry.label),
          metaHtml: fmtShortDate(entry.date),
          trailingHtml: `<strong class="mono primary">${money(entry.amount)}</strong>${vidaEdit() ? `<button type="button" class="btn btn-icon danger" data-action="imp-del" data-id="${esc(entry.id)}" aria-label="Apagar ${esc(entry.label)}">${icon('trash', 13)}</button>` : ''}`,
          leftActions: editOnly([{ label: 'Apagar', ico: 'trash', tone: 'danger', action: 'imp-del', attrs: { id: entry.id } }])
        })).join('')}
      </div>
    </section>
  `;
}

export function renderVida() {
  const sub = state.subTabs.vida || 'hoje';
  if (sub === 'hoje') return renderVidaTodaySubTab();
  if (sub === 'dados') return `<section class="panel vida-head-only">${renderVidaHeader('dados', { pencil: false })}</section>${renderDadosSection()}`;
  if (sub === 'autoconhecimento') return renderAutoconhecimentoSubTab();
  if (sub === 'cuidados' || sub === 'saude' || sub === 'tracker') {
    const care = careStatus();
    return `
      <section class="panel">
        ${renderVidaHeader('cuidados')}
        <div class="vida-care-sum">
          <div><b class="mono">${care.medsTaken}/${care.meds}</b><span class="tiny muted">saúde hoje</span></div>
          <div><b class="mono ${care.late.length ? 'amber' : ''}">${care.late.length}</b><span class="tiny muted">${care.late.length === 1 ? 'manutenção atrasada' : 'manutenções atrasadas'}</span></div>
          <div><b class="mono">${care.nextMed?.timeHint ? esc(care.nextMed.timeHint) : '—'}</b><span class="tiny muted trunc-1">${care.nextMed ? esc(care.nextMed.name) : 'tudo em dia'}</span></div>
        </div>
      </section>
      ${renderSaudeSection()}${renderTrackerSection()}`;
  }
  if (sub === 'estantes') return renderEstantesSubTab();
  if (sub === 'financas') return renderFinancasSubTab();
  return renderEventosSubTab();
}

/* -------------------- MODAIS: EVENTO (COM PREVISÃO DO TEMPO!) -------------------- */
function openEventDetailModal(ev, render) {
  const imgHref = safeHref(ev.imageUrl);
  const mapsHref = buildMapsHref(ev);
  const linkHref = safeHref(ev.linkUrl);
  const cityForWx = state.userCity || ev.address || '';

  openModal(
    ev.title,
    `
      <div class="col">
        ${imgHref ? `<img src="${esc(imgHref)}" alt="${esc(ev.title)}" class="event-cover-lg">` : ''}
        <div class="row-wrap">
          <span class="badge badge-cyan">${esc(ev.occasion)}</span>
          <span class="badge">${esc(ev.type)}</span>
          <span class="badge">${esc(ev.status)}</span>
          <span class="badge">${money(ev.budget)}</span>
          ${ev.date ? `<span class="badge">📅 ${fmtFullDateBR(ev.date)}${ev.time ? ` · ${ev.time}` : ''}</span>` : ''}
        </div>

        <!-- PREVISÃO DO TEMPO PARA O DIA DO ENCONTRO -->
        <div class="card" id="ev-wx-box">
          <div class="tiny muted">Carregando previsão do tempo...</div>
        </div>

        ${(ev.placeName || ev.address) ? `
          <div class="card">
            <div class="label mb-1">Local</div>
            <div class="small bold">${esc(ev.placeName || 'Local')}</div>
            ${ev.address ? `<div class="tiny muted mt-1">${esc(ev.address)}</div>` : ''}
            <div class="row-wrap mt-2">
              ${mapsHref ? `<a class="btn btn-xs btn-primary" href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer">📍 Google Maps ↗</a>` : ''}
              ${linkHref ? `<a class="btn btn-xs btn-cyan" href="${esc(linkHref)}" target="_blank" rel="noopener noreferrer">Site / Cardápio ↗</a>` : ''}
            </div>
          </div>
        ` : (linkHref ? `<a class="btn btn-xs btn-cyan" href="${esc(linkHref)}" target="_blank" rel="noopener noreferrer">Abrir link salvo ↗</a>` : '')}

        ${ev.notes ? `
          <div class="card">
            <div class="label mb-1">Roteiro & Plano B</div>
            <p class="small muted" style="white-space:pre-line">${esc(ev.notes)}</p>
          </div>
        ` : ''}

        <div class="card col">
          <div class="between">
            <div class="label mb-0">Checklist de Protagonista</div>
            <button type="button" class="btn btn-xs btn-ghost" id="evd-add-default">+ Itens padrão</button>
          </div>
          ${(ev.checklist || []).map(ck => `
            <button type="button" class="sub-row" data-ev-ck="${esc(ck.id)}">
              <span class="chk ${ck.done ? 'on' : ''}" style="width:16px;height:16px;font-size:10px" aria-hidden="true">${ck.done ? '✓' : ''}</span>
              <span class="small ${ck.done ? 'strike' : ''}">${esc(ck.text)}</span>
            </button>
          `).join('') || `<p class="tiny dim">Sem checklist ainda.</p>`}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>
      <button type="button" class="btn btn-primary" id="evd-edit">✎ Editar Plano</button>
    `
  );

  populateWeatherBox('ev-wx-box', cityForWx, ev.date);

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
    DEFAULT_LEADER_CHECKLIST.forEach(text => {
      if (!ev.checklist.some(c => c.text === text)) {
        ev.checklist.push({ id: uid('ec'), text, done: false });
      }
    });
    saveState();
    render();
    openEventDetailModal(ev, render);
  };

  document.getElementById('evd-edit').onclick = () => openEventFormModal(ev, render);
}

function openEventFormModal(ev, render) {
  openModal(
    ev ? 'Editar Plano / Presente' : 'Novo Plano / Presente',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fev-t" value="${esc(ev ? ev.title : '')}" placeholder="Ex: Jantar, Aniversário, Presente"></div>
      <div class="grid-3">
        <div class="field">
          <label class="label">Ocasião</label>
          <select class="select" id="fev-o">
            ${EVENT_OCCASIONS.map(o => `<option ${ev?.occasion === o ? 'selected' : ''}>${o}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Tipo</label>
          <select class="select" id="fev-ty">
            ${EVENT_TYPES.map(t => `<option ${ev?.type === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Status</label>
          <select class="select" id="fev-st">
            ${EVENT_STATUSES.map(s => `<option ${ev?.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-3">
        <div class="field"><label class="label">Data (checa o clima)</label><input class="input" type="date" id="fev-d" value="${esc(ev ? ev.date : '')}"></div>
        <div class="field"><label class="label">Horário</label><input class="input" id="fev-hr" value="${esc(ev ? ev.time : '')}" placeholder="19:30"></div>
        <div class="field"><label class="label">Orçamento (R$)</label><input class="input" type="number" min="0" id="fev-b" value="${esc(ev ? ev.budget : 0)}"></div>
      </div>
      <div class="card mb-3" id="fev-wx-preview">
        <div class="tiny dim">Escolha uma data acima para ver a previsão do tempo na hora.</div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Nome do local / loja</label><input class="input" id="fev-pl" value="${esc(ev ? ev.placeName : '')}"></div>
        <div class="field"><label class="label">Endereço / Bairro</label><input class="input" id="fev-ad" value="${esc(ev ? ev.address : '')}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Link Google Maps</label><input class="input" id="fev-mp" value="${esc(ev ? ev.mapsUrl : '')}" placeholder="https://maps.google.com/..."></div>
        <div class="field"><label class="label">Link site / Instagram</label><input class="input" id="fev-lk" value="${esc(ev ? ev.linkUrl : '')}" placeholder="https://..."></div>
      </div>
      <div class="field"><label class="label">URL da Imagem de referência</label><input class="input" id="fev-im" value="${esc(ev ? ev.imageUrl : '')}" placeholder="https://...jpg"></div>
      <div class="field"><label class="label">Roteiro / Plano B</label><textarea class="textarea" id="fev-no">${esc(ev ? ev.notes : '')}</textarea></div>
      <div class="field mb-0">
        <label class="label">Checklist (um passo por linha)</label>
        <textarea class="textarea" id="fev-ck">${esc(ev ? (ev.checklist || []).map(c => c.text).join('\n') : '')}</textarea>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Cancelar</button>
      <button type="button" class="btn btn-primary" id="fev-save">Salvar</button>
    `
  );

  const dateInp = document.getElementById('fev-d');
  const checkFormWeather = () => {
    const city = state.userCity || document.getElementById('fev-ad')?.value.trim() || '';
    populateWeatherBox('fev-wx-preview', city, dateInp.value);
  };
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
      type: document.getElementById('fev-ty').value,
      status: document.getElementById('fev-st').value,
      date: dateInp.value,
      time: document.getElementById('fev-hr').value.trim(),
      budget: Math.max(0, Number(document.getElementById('fev-b').value) || 0),
      placeName: document.getElementById('fev-pl').value.trim(),
      address: document.getElementById('fev-ad').value.trim(),
      mapsUrl: document.getElementById('fev-mp').value.trim(),
      linkUrl: document.getElementById('fev-lk').value.trim(),
      imageUrl: document.getElementById('fev-im').value.trim(),
      notes: document.getElementById('fev-no').value.trim(),
      checklist
    };

    if (ev) Object.assign(ev, payload);
    else state.vida.events.unshift({ id: uid('ev'), ...payload });

    saveState();
    closeModal();
    render();
    toast('Plano salvo!', 'emerald');
  };
}

function openEventAiDiscoverModal(render) {
  openModal(
    'Descobrir Lugares, Presentes & Roteiro',
    `
      <div class="col">
        <div class="grid-2">
          <div class="field mb-0"><label class="label">Cidade / Bairro</label><input class="input" id="eai-city" value="${esc(state.userCity || '')}" placeholder="Ex: Curitiba, PR"></div>
          <div class="field mb-0"><label class="label">Orçamento aprox. (R$)</label><input class="input" type="number" id="eai-bud" value="150"></div>
        </div>
        <div class="grid-2">
          <div class="field mb-0"><label class="label">Ocasião</label><select class="select" id="eai-occ">${EVENT_OCCASIONS.map(o => `<option>${o}</option>`).join('')}</select></div>
          <div class="field mb-0"><label class="label">Tipo</label><select class="select" id="eai-typ">${EVENT_TYPES.map(t => `<option>${t}</option>`).join('')}</select></div>
        </div>
        <div class="field mb-0"><label class="label">O que procura (ex: cafeteria, restaurante japonês, parque, cinema)</label><input class="input" id="eai-vibe" placeholder="Deixe vazio para sugestões gerais"></div>
        <div id="eai-results" class="col"></div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>
      <button type="button" class="btn btn-ghost" id="eai-web">Gemini Web ↗</button>
      <button type="button" class="btn btn-primary" id="eai-run">${hasGeminiKey() ? '✨ Gerar com IA' : '🔍 Buscar Lugares Reais'}</button>
    `
  );

  const readParams = () => ({
    city: document.getElementById('eai-city').value.trim(),
    budget: document.getElementById('eai-bud').value.trim(),
    occasion: document.getElementById('eai-occ').value,
    type: document.getElementById('eai-typ').value,
    vibe: document.getElementById('eai-vibe').value.trim()
  });

  document.getElementById('eai-web').onclick = () => {
    const p = readParams();
    if (p.city && !state.userCity) {
      state.userCity = p.city;
      saveState();
    }
    openGeminiWebWithPrompt(buildEventPlannerPrompt(p));
  };

  const runBtn = document.getElementById('eai-run');
  runBtn.onclick = async () => {
    const p = readParams();
    if (p.city && !state.userCity) {
      state.userCity = p.city;
      saveState();
    }
    runBtn.disabled = true;
    runBtn.textContent = 'Buscando...';
    const out = document.getElementById('eai-results');
    out.innerHTML = `<p class="tiny muted">Buscando opções reais em ${esc(p.city || 'sua região')}...</p>`;
    try {
      let list = [];
      if (hasGeminiKey()) {
        const res = await callGeminiAPI(buildEventPlannerJsonPrompt(p), { expectJson: true });
        list = Array.isArray(res?.suggestions) ? res.suggestions : [];
      } else {
        list = await searchRealPlacesInCity(p);
      }
      if (!list.length) throw new Error('Nenhuma opção encontrada.');

      out.innerHTML = list.map((s, idx) => {
        const q = encodeURIComponent(s.searchQuery || `${s.placeName || s.title} ${p.city}`);
        return `
          <div class="card col" style="gap:6px">
            <div class="between">
              <strong class="small">${esc(s.title)}</strong>
              <span class="badge">${money(s.budget)}</span>
            </div>
            <div class="tiny primary">📍 ${esc(s.placeName || '')}${s.address ? ` · ${esc(s.address)}` : ''}</div>
            <p class="tiny muted">${esc(s.notes || '')}</p>
            <div class="row-wrap">
              <a class="btn btn-xs btn-ghost" href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener noreferrer">Maps ↗</a>
              <a class="btn btn-xs btn-ghost" href="https://www.google.com/search?tbm=isch&q=${q}" target="_blank" rel="noopener noreferrer">Fotos ↗</a>
              <button type="button" class="btn btn-xs btn-primary" data-save-sugg="${idx}">+ Salvar plano</button>
            </div>
          </div>
        `;
      }).join('');

      out.querySelectorAll('[data-save-sugg]').forEach(btn => {
        btn.onclick = () => {
          const s = list[Number(btn.dataset.saveSugg)];
          const q = encodeURIComponent(s.searchQuery || `${s.placeName || s.title} ${p.city}`);
          state.vida.events.unshift({
            id: uid('ev'),
            title: s.title || 'Plano',
            occasion: p.occasion,
            type: p.type,
            date: '',
            time: '',
            status: 'Planejando',
            placeName: s.placeName || '',
            address: s.address || p.city,
            mapsUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
            linkUrl: '',
            imageUrl: '',
            budget: Number(s.budget) || Number(p.budget) || 0,
            notes: s.notes || '',
            checklist: (s.checklist || DEFAULT_LEADER_CHECKLIST).map(t => ({ id: uid('ec'), text: String(t), done: false }))
          });
          saveState();
          render();
          btn.textContent = '✓ Salvo!';
          btn.disabled = true;
          toast('Plano adicionado!', 'emerald');
        };
      });
    } catch (err) {
      out.innerHTML = `<p class="tiny danger">${esc(err.message || 'Erro ao buscar lugares.')}</p>`;
    } finally {
      runBtn.disabled = false;
      runBtn.textContent = hasGeminiKey() ? '✨ Gerar com IA' : '🔍 Buscar Lugares Reais';
    }
  };
}

/* -------------------- MODAIS: ESTANTES (BUSCA COM CAPAS + TRACKERS) -------------------- */
function openMediaSearchModal(render) {
  openModal(
    '🔍 Buscar Mídia com Capa Automática',
    `
      <div class="col">
        <div class="row">
          <select class="select" style="width:120px" id="ms-type">
            <option>Anime</option>
            <option>Mangá</option>
            <option>Livro</option>
            <option>Filme</option>
            <option>Série</option>
          </select>
          <input class="input flex-1" id="ms-q" placeholder="Digite o título...">
          <button type="button" class="btn btn-sm btn-primary" id="ms-go">Buscar</button>
        </div>
        <div id="ms-results" class="col mt-2"></div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>
      <button type="button" class="btn btn-cyan" id="ms-manual">+ Cadastrar manualmente</button>
    `
  );

  document.getElementById('ms-manual').onclick = () => openMediaModal(null, render);

  const run = async () => {
    const type = document.getElementById('ms-type').value;
    const q = document.getElementById('ms-q').value.trim();
    if (!q) return;
    const out = document.getElementById('ms-results');
    out.innerHTML = `<p class="tiny muted">Buscando "${esc(q)}"...</p>`;
    try {
      const results = await searchMediaCatalogOnline(type, q);
      if (!results.length) {
        out.innerHTML = `<p class="tiny amber">Nenhum resultado encontrado. Tente outro nome ou cadastre manualmente.</p>`;
        return;
      }
      out.innerHTML = results.map((r, idx) => `
        <div class="card row" style="gap:10px;padding:10px">
          ${r.coverUrl ? `<img src="${esc(r.coverUrl)}" alt="" class="media-cover" loading="lazy">` : ''}
          <div class="col flex-1" style="gap:4px">
            <strong class="small">${esc(r.title)}</strong>
            <div class="tiny muted mono">${esc(r.type)}${r.total ? ` · ${r.total} ${esc(r.unit)}` : ''}</div>
            <div class="row-wrap mt-1">
              <button type="button" class="btn btn-xs btn-primary" data-ms-add="${idx}" data-st="Consumindo">+ Consumindo</button>
              <button type="button" class="btn btn-xs btn-ghost" data-ms-add="${idx}" data-st="Na fila">+ Na fila</button>
              <button type="button" class="btn btn-xs btn-ghost" data-ms-add="${idx}" data-st="Concluído">+ Concluído</button>
            </div>
          </div>
        </div>
      `).join('');

      out.querySelectorAll('[data-ms-add]').forEach(btn => {
        btn.onclick = () => {
          const chosen = results[Number(btn.dataset.msAdd)];
          const status = btn.dataset.st;
          state.vida.mediaItems.unshift({
            id: uid('mi'),
            type: chosen.type,
            title: chosen.title,
            status,
            progress: status === 'Concluído' ? chosen.total : 0,
            total: chosen.total,
            unit: chosen.unit,
            rating: 0,
            coverUrl: chosen.coverUrl,
            url: chosen.url,
            source: chosen.source,
            notes: ''
          });
          saveState();
          render();
          btn.textContent = '✓ Adicionado';
          btn.disabled = true;
          toast(`"${chosen.title}" adicionado à estante!`, 'emerald');
        };
      });
    } catch (err) {
      out.innerHTML = `<p class="tiny danger">Erro ao buscar catálogo online.</p>`;
    }
  };

  document.getElementById('ms-go').onclick = run;
  document.getElementById('ms-q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') run();
  });
}

function openTrackersAndLinksModal(render) {
  const cfg = state.vida.trackerConfig || {};
  openModal(
    'Trackers & Links das Estantes',
    `
      <div class="col">
        <div class="card col">
          <div class="label mb-0">Sincronizar AniList (Animes & Mangás)</div>
          <div class="row">
            <input class="input flex-1" id="tr-anilist-user" value="${esc(cfg.anilistUser || '')}" placeholder="Seu username no AniList">
            <button type="button" class="btn btn-sm btn-primary" data-action="tracker-sync-anilist">↻ Sincronizar</button>
          </div>
        </div>

        <div class="card col">
          <div class="label mb-0">Importar MyAnimeList (Favoritos)</div>
          <div class="row">
            <input class="input flex-1" id="tr-mal-user" value="${esc(cfg.malUser || '')}" placeholder="Seu username no MAL">
            <button type="button" class="btn btn-sm btn-cyan" data-action="tracker-sync-mal">↻ Importar</button>
          </div>
        </div>

        <div class="card between">
          <div>
            <div class="small bold">Importar CSV (Letterboxd / Goodreads)</div>
            <div class="tiny muted">Exporte seu CSV do site e importe aqui.</div>
          </div>
          <label class="btn btn-sm btn-ghost" style="cursor:pointer">
            Escolher CSV
            <input type="file" accept=".csv,text/csv" class="hidden" data-action="tracker-import-csv">
          </label>
        </div>

        <div class="card col">
          <div class="between">
            <div class="label mb-0">Links das suas Estantes Externas</div>
            <button type="button" class="btn btn-xs btn-primary" data-action="slink-add">+ Link</button>
          </div>
          ${(state.vida.shelfLinks || []).map(link => `
            <div class="health-row">
              <div class="flex-1">
                <div class="small">${esc(link.label)}</div>
                <div class="tiny dim mono">${esc(link.url)}</div>
              </div>
              <div class="row" style="gap:2px">
                <button type="button" class="btn btn-icon" data-action="slink-edit" data-id="${esc(link.id)}" aria-label="Editar">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="slink-del" data-id="${esc(link.id)}" aria-label="Excluir">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `,
    `<button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>`
  );
}

function openShelfLinkModal(link, render) {
  openModal(
    link ? 'Editar Link de Estante' : 'Novo Link de Estante',
    `
      <div class="field"><label class="label">Nome da Estante</label><input class="input" id="fsl-l" value="${esc(link ? link.label : '')}" placeholder="Ex: Letterboxd, AniList, Minha Estante"></div>
      <div class="field mb-0"><label class="label">URL</label><input class="input" id="fsl-u" value="${esc(link ? link.url : '')}" placeholder="https://..."></div>
    `,
    `<button type="button" class="btn btn-primary" id="fsl-save">Salvar</button>`
  );
  document.getElementById('fsl-save').onclick = () => {
    const label = document.getElementById('fsl-l').value.trim();
    const url = document.getElementById('fsl-u').value.trim();
    if (!label) return;
    if (link) {
      link.label = label;
      link.url = url;
    } else {
      state.vida.shelfLinks.push({ id: uid('sl'), label, type: 'Geral', url });
    }
    saveState();
    closeModal();
    render();
  };
}

function openMediaModal(item, render) {
  openModal(
    item ? 'Editar Mídia' : 'Adicionar Manualmente',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fmd-t" value="${esc(item ? item.title : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Tipo</label>
          <select class="select" id="fmd-ty">${MEDIA_TYPES.slice(1).map(t => `<option ${item?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label class="label">Status</label>
          <select class="select" id="fmd-st">${MEDIA_STATUSES.slice(1).map(s => `<option ${item?.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
      </div>
      <div class="grid-4">
        <div class="field"><label class="label">Atual</label><input class="input" type="number" min="0" id="fmd-p" value="${esc(item ? item.progress : 0)}"></div>
        <div class="field"><label class="label">Total</label><input class="input" type="number" min="0" id="fmd-tot" value="${esc(item ? item.total : 0)}"></div>
        <div class="field"><label class="label">Unidade</label><input class="input" id="fmd-u" value="${esc(item ? item.unit : 'ep')}"></div>
        <div class="field"><label class="label">Nota (0-10)</label><input class="input" type="number" min="0" max="10" id="fmd-r" value="${esc(item ? item.rating : 0)}"></div>
      </div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">Link externo</label><input class="input" id="fmd-url" value="${esc(item ? item.url : '')}" placeholder="https://..."></div>
        <div class="field mb-0"><label class="label">URL da capa</label><input class="input" id="fmd-cov" value="${esc(item ? item.coverUrl : '')}" placeholder="https://..."></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fmd-save">Salvar</button>`
  );

  document.getElementById('fmd-save').onclick = () => {
    const title = document.getElementById('fmd-t').value.trim();
    if (!title) return;
    const payload = {
      title,
      type: document.getElementById('fmd-ty').value,
      status: document.getElementById('fmd-st').value,
      progress: Math.max(0, Number(document.getElementById('fmd-p').value) || 0),
      total: Math.max(0, Number(document.getElementById('fmd-tot').value) || 0),
      unit: document.getElementById('fmd-u').value.trim() || 'ep',
      rating: Math.max(0, Math.min(10, Number(document.getElementById('fmd-r').value) || 0)),
      url: document.getElementById('fmd-url').value.trim(),
      coverUrl: document.getElementById('fmd-cov').value.trim()
    };
    if (item) Object.assign(item, payload);
    else state.vida.mediaItems.unshift({ id: uid('mi'), source: 'manual', notes: '', ...payload });
    saveState();
    closeModal();
    render();
  };
}

function openSubscriptionModal(sub, render) {
  openModal(
    sub ? 'Editar Assinatura' : 'Nova Assinatura',
    `
      <div class="grid-2">
        <div class="field"><label class="label">Nome</label><input class="input" id="fsb-n" value="${esc(sub ? sub.name : '')}"></div>
        <div class="field"><label class="label">Categoria</label><input class="input" id="fsb-c" value="${esc(sub ? sub.category : 'Serviço')}"></div>
      </div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">Valor/mês (R$)</label><input class="input" type="number" step="0.01" min="0" id="fsb-p" value="${esc(sub ? sub.price : 0)}"></div>
        <div class="field mb-0"><label class="label">Dia renovação</label><input class="input" type="number" min="1" max="31" id="fsb-d" value="${esc(sub ? sub.day : 10)}"></div>
      </div>
    `,
    `<button type="button" class="btn btn-primary" id="fsb-save">Salvar</button>`
  );

  document.getElementById('fsb-save').onclick = () => {
    const name = document.getElementById('fsb-n').value.trim();
    if (!name) return;
    const payload = {
      name,
      category: document.getElementById('fsb-c').value.trim(),
      price: Math.max(0, Number(document.getElementById('fsb-p').value) || 0),
      day: Math.max(1, Math.min(31, Number(document.getElementById('fsb-d').value) || 1))
    };
    if (sub) Object.assign(sub, payload);
    else state.subs.push({ id: uid('sb'), using: true, ...payload });
    saveState();
    closeModal();
    render();
  };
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

function mergeImportedMedia(imported, sourceKey) {
  const existing = state.vida.mediaItems || [];
  const kept = existing.filter(item => item.source !== sourceKey);
  state.vida.mediaItems = [...imported, ...kept];
}

/* -------------------- EVENTOS -------------------- */
const CLICK_ACTIONS = {
  'vida-sub': (el, render) => {
    state.subTabs.vida = el.dataset.sub;
    playSfx('click');
    saveState();
    render();
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.querySelector('.vida-nav-item.active')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
  },
  'vida-toggle-edit': (_, render) => {
    state.ui.vidaEditMode = !state.ui.vidaEditMode;
    playSfx(state.ui.vidaEditMode ? 'toggle_on' : 'toggle_off');
    haptic('light');
    render();
  },
  'ev-done': (el, render) => {
    const ev = state.vida.events.find(x => x.id === el.dataset.id);
    if (!ev) return;
    const prev = ev.status;
    ev.status = 'Feito';
    haptic('success');
    playSfx('check');
    saveState();
    render();
    toastUndo(`"${ev.title}" marcado como feito`, () => { ev.status = prev; saveState(); render(); });
  },
  'sub-paid': (el, render) => {
    const sub = state.subs.find(x => x.id === el.dataset.id);
    if (!sub) return;
    sub.paid = sub.paid && typeof sub.paid === 'object' ? sub.paid : {};
    const key = monthKey();
    if (sub.paid[key]) delete sub.paid[key]; else sub.paid[key] = todayISO();
    haptic(sub.paid[key] ? 'success' : 'light');
    playSfx(sub.paid[key] ? 'check' : 'uncheck');
    saveState();
    render();
  },
  'ev-filter': (el, render) => {
    state.ui.eventFilter = el.dataset.cat;
    render();
  },
  'ev-open': (el, render) => {
    const ev = state.vida.events.find(x => x.id === el.dataset.id);
    if (ev) openEventDetailModal(ev, render);
  },
  'ev-add': (_, render) => openEventFormModal(null, render),
  'ev-edit': (el, render) => openEventFormModal(state.vida.events.find(x => x.id === el.dataset.id), render),
  'ev-del': (el, render) => {
    const idx = state.vida.events.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.vida.events.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      state.vida.events.splice(Math.min(idx, state.vida.events.length), 0, removed);
      saveState();
      render();
    });
  },
  'ev-ai-discover': (_, render) => openEventAiDiscoverModal(render),

  /* --- Estantes --- */
  'media-search-add': (_, render) => openMediaSearchModal(render),
  'open-trackers-modal': (_, render) => openTrackersAndLinksModal(render),
  'slink-add': (_, render) => openShelfLinkModal(null, render),
  'slink-edit': (el, render) => openShelfLinkModal(state.vida.shelfLinks.find(x => x.id === el.dataset.id), render),
  'slink-del': (el, render) => {
    state.vida.shelfLinks = state.vida.shelfLinks.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
    openTrackersAndLinksModal(render);
  },
  'tracker-sync-anilist': async (_, render) => {
    const user = document.getElementById('tr-anilist-user')?.value.trim() || '';
    state.vida.trackerConfig.anilistUser = user;
    saveState();
    toast('Sincronizando AniList...', '');
    try {
      const items = await fetchAniListUserMedia(user);
      mergeImportedMedia(items, 'anilist');
      saveState();
      closeModal();
      render();
      toast(`${items.length} títulos sincronizados do AniList!`, 'emerald');
    } catch (err) {
      toast(err.message || 'Falha ao sincronizar AniList.', 'rose');
    }
  },
  'tracker-sync-mal': async (_, render) => {
    const user = document.getElementById('tr-mal-user')?.value.trim() || '';
    state.vida.trackerConfig.malUser = user;
    saveState();
    toast('Buscando MyAnimeList...', '');
    try {
      const items = await fetchMalUserFavorites(user);
      mergeImportedMedia(items, 'mal');
      saveState();
      closeModal();
      render();
      toast(`${items.length} favoritos importados do MAL!`, 'emerald');
    } catch (err) {
      toast(err.message || 'Falha ao buscar MAL.', 'rose');
    }
  },
  'media-type-filter': (el, render) => {
    state.ui.shelfTypeFilter = el.dataset.type;
    render();
  },
  'media-status-filter': (el, render) => {
    state.ui.shelfStatusFilter = el.dataset.status;
    render();
  },
  'media-sheet': (el, render) => openMediaQuickSheet(el.dataset.id, render),
  'media-toggle-track': (el, render) => {
    const item = (state.vida.mediaItems || []).find(x => x.id === el.dataset.id);
    if (!item) return;
    item.tracked = !item.tracked;
    haptic('light');
    playSfx('click');
    saveState();
    render();
    toast(item.tracked ? `"${item.title}" rastreado em Hoje → Tarefas` : `"${item.title}" silenciado em Hoje`, item.tracked ? 'emerald' : '');
  },
  'media-add': (_, render) => openMediaModal(null, render),
  'media-edit': (el, render) => openMediaModal(state.vida.mediaItems.find(x => x.id === el.dataset.id), render),
  'media-del': (el, render) => {
    const idx = state.vida.mediaItems.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.vida.mediaItems.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.title}" removido`, () => {
      state.vida.mediaItems.splice(Math.min(idx, state.vida.mediaItems.length), 0, removed);
      saveState();
      render();
    });
  },
  'media-step': (el, render) => {
    const item = state.vida.mediaItems.find(x => x.id === el.dataset.id);
    if (!item) return;
    const delta = Number(el.dataset.delta) || 1;
    item.progress = Math.max(0, (Number(item.progress) || 0) + delta);
    if (delta > 0 && item.status === 'Na fila') item.status = 'Consumindo';
    if (item.total > 0 && item.progress >= item.total) {
      item.progress = item.total;
      item.status = 'Concluído';
      toast(`"${item.title}" concluído!`, 'emerald');
    }
    saveState();
    render();
  },

  /* --- Autoconhecimento --- */
  'sk-add': (_, render) => openSelfBlockModal(null, render),
  'sk-presets': (_, render) => openSelfPresetsModal(render),
  'sk-edit': (el, render) => openSelfBlockModal((state.vida.selfKnowledge || []).find(b => b.id === el.dataset.id), render),
  'sk-del': (el, render) => {
    confirmModal('Excluir Bloco', 'Remover este bloco do seu Quadro de Autoconhecimento?', () => {
      state.vida.selfKnowledge = (state.vida.selfKnowledge || []).filter(b => b.id !== el.dataset.id);
      saveState();
      render();
    });
  },
  'sk-move': (el, render) => {
    const arr = state.vida.selfKnowledge || [];
    const idx = arr.findIndex(b => b.id === el.dataset.id);
    const to = idx + Number(el.dataset.dir);
    if (idx >= 0 && to >= 0 && to < arr.length) {
      [arr[idx], arr[to]] = [arr[to], arr[idx]];
      saveState();
      render();
    }
  },
  'sk-answer-prompt': (_, render) => openAnswerPromptModal(render),
  'sk-prompt-to-diary': (_, render) => {
    const prompt = getDailyReflectionPrompt();
    const newId = uid('d');
    const bookId = state.diaryBooks[0]?.id || 'noite';
    state.diary.unshift({
      id: newId,
      book: bookId,
      title: `Reflexão · ${fmtShortDate(todayISO())}`,
      mood: 'Inspirado',
      tags: ['autoconhecimento'],
      favorite: false,
      content: `${prompt}\n\n`,
      contentHtml: `<p>${esc(prompt)}</p><p><br></p>`,
      attachments: [],
      links: [],
      date: todayISO(),
      updatedAt: todayISO()
    });
    state.activeTab = '05';
    state.ui.openDiaryBookId = bookId;
    state.ui.openDiaryEntryId = newId;
    state.ui.diaryView = 'editor';
    saveState();
    render();
    toast('Pergunta enviada para Cadernos!', 'emerald');
  },

  /* --- Finanças --- */
  'sub-toggle': (el, render) => {
    const sub = state.subs.find(x => x.id === el.dataset.id);
    if (!sub) return;
    sub.using = !sub.using;
    haptic('light');
    saveState();
    render();
  },
  'sub-add': (_, render) => openSubscriptionModal(null, render),
  'sub-edit': (el, render) => openSubscriptionModal(state.subs.find(x => x.id === el.dataset.id), render),
  'sub-del': (el, render) => {
    const idx = state.subs.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.subs.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.name}" removida`, () => {
      state.subs.splice(Math.min(idx, state.subs.length), 0, removed);
      saveState();
      render();
    });
  },
  'open-impulse-modal': (_, render) => openImpulseModal(render),
  'imp-del': (el, render) => {
    const idx = state.impulseHistory.findIndex(x => x.id === el.dataset.id);
    if (idx < 0) return;
    const [removed] = state.impulseHistory.splice(idx, 1);
    haptic('warning');
    saveState();
    render();
    toastUndo(`"${removed.label}" removido`, () => {
      state.impulseHistory.splice(Math.min(idx, state.impulseHistory.length), 0, removed);
      saveState();
      render();
    });
  }
};

export function handleVidaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleVidaChange(act, el, render) {
  if (act === 'media-quick-status') {
    const item = state.vida.mediaItems.find(x => x.id === el.dataset.id);
    if (!item) return false;
    item.status = el.value;
    if (item.status === 'Concluído' && item.total > 0) item.progress = item.total;
    saveState();
    render();
    return true;
  }

  if (act === 'tracker-import-csv' && el.files?.[0]) {
    const reader = new FileReader();
    reader.onload = () => {
      const items = parseTrackerCsv(String(reader.result || ''));
      if (!items.length) {
        toast('CSV não reconhecido (suporta Letterboxd e Goodreads).', 'amber');
        return;
      }
      state.vida.mediaItems = [...items, ...(state.vida.mediaItems || [])];
      saveState();
      closeModal();
      render();
      toast(`${items.length} itens importados do CSV!`, 'emerald');
    };
    reader.readAsText(el.files[0]);
    return true;
  }
  return false;
}
