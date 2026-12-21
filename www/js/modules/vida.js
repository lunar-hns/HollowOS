import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, diffDaysFromToday, fmtShortDate, fmtFullDateBR, money, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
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
import { tabGearButton } from '../services/tabConfig.js';
import { playSfx } from '../services/sound.js';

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

/* -------------------- SUB-NAV -------------------- */
function renderSubNav(sub) {
  const tabs = [
    ['hoje', 'Hoje'],
    ['autoconhecimento', 'Autoconhecimento'],
    ['eventos', 'Eventos'],
    ['saude', 'Saúde'],
    ['tracker', 'Manutenção'],
    ['estantes', 'Estantes'],
    ['financas', 'Finanças']
  ];
  return `
    <div class="tab-subbar">
      <div class="sub-tabs" role="tablist" aria-label="Visões da aba Vida">
        ${tabs.map(([id, lbl]) => `
          <button type="button" role="tab" aria-selected="${sub === id}" class="sub-tab ${sub === id ? 'active' : ''}" data-action="vida-sub" data-sub="${id}">${lbl}</button>
        `).join('')}
      </div>
      ${tabGearButton('07')}
    </div>
  `;
}

function renderVidaTodaySubTab() {
  const today = todayISO();
  const pendingMeds = state.healthGroups.flatMap(g => g.items.filter(it => !it.taken).map(it => ({ gid: g.id, item: it })));
  const dueTracker = (state.radar || []).filter(entry => {
    const last = entry.history?.length ? entry.history[entry.history.length - 1] : null;
    return last !== today && diffDaysFromToday(last) >= entry.intervalDays;
  });
  const upcomingEvents = (state.vida.events || []).filter(ev => ev.status !== 'Feito' && ev.date).slice(0, 4);
  const consuming = (state.vida.mediaItems || []).filter(m => m.status === 'Consumindo').slice(0, 4);
  const mantra = (state.vida.selfKnowledge || []).find(b => b.kind === 'mantra') || (state.vida.selfKnowledge || [])[0];

  return `
    ${mantra ? `
      <section class="panel" style="border-color:color-mix(in srgb, ${esc(mantra.color || 'var(--primary)')} 45%, var(--border));background:color-mix(in srgb, ${esc(mantra.color || 'var(--primary)')} 7%, var(--panel))">
        <div class="between">
          <div>
            <div class="sec-kicker" style="color:${esc(mantra.color || 'var(--primary)')}">${esc(mantra.title)}</div>
            <div class="small bold mt-1" style="font-size:14px;line-height:1.5">“${esc(mantra.content || (mantra.tags || []).join(' · '))}”</div>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="vida-sub" data-sub="autoconhecimento">Quadro →</button>
        </div>
      </section>
    ` : ''}

    <div class="grid-2">
      <section class="panel">
        <div class="between mb-2">
          <div class="sec-title">Saúde & Manutenção Hoje</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="vida-sub" data-sub="saude">Saúde →</button>
        </div>
        <div class="col" style="gap:6px">
          ${pendingMeds.map(({ gid, item }) => `
            <button type="button" class="sub-row" data-action="med-toggle" data-gid="${esc(gid)}" data-id="${esc(item.id)}" style="justify-content:space-between;width:100%">
              <span class="row"><span class="chk" style="width:15px;height:15px" aria-hidden="true"></span><span class="small">${esc(item.name)}</span></span>
              <span class="tiny mono primary">${esc(item.timeHint || 'Saúde')}</span>
            </button>
          `).join('')}
          ${dueTracker.map(entry => `
            <button type="button" class="sub-row" data-action="radar-toggle" data-id="${esc(entry.id)}" style="justify-content:space-between;width:100%">
              <span class="row"><span class="chk" style="width:15px;height:15px" aria-hidden="true"></span><span class="small">${esc(entry.name)}</span></span>
              <span class="tiny mono amber">Manutenção</span>
            </button>
          `).join('')}
          ${!pendingMeds.length && !dueTracker.length ? `<p class="tiny muted">Saúde e Manutenção todos em dia hoje ✓</p>` : ''}
        </div>
      </section>

      <section class="panel">
        <div class="between mb-2">
          <div class="sec-title">Próximos Eventos & Estante</div>
          <button type="button" class="btn btn-xs btn-ghost" data-action="vida-sub" data-sub="estantes">Estantes →</button>
        </div>
        <div class="col" style="gap:6px">
          ${upcomingEvents.map(ev => `
            <button type="button" class="sub-row" data-action="ev-open" data-id="${esc(ev.id)}" style="justify-content:space-between;width:100%">
              <span class="small bold">${esc(ev.title)}</span>
              <span class="tiny mono primary">${fmtShortDate(ev.date)}</span>
            </button>
          `).join('')}
          ${consuming.map(m => `
            <div class="between" style="padding:5px 7px;border:1px solid var(--border-soft);border-radius:var(--radius)">
              <span class="small">${esc(m.title)}</span>
              <span class="tiny dim mono">${esc(m.type)} · ${m.progress || 0}${m.total ? `/${m.total}` : ''}</span>
            </div>
          `).join('')}
          ${!upcomingEvents.length && !consuming.length ? `<p class="tiny muted">Nenhum evento marcado ou mídia em andamento.</p>` : ''}
        </div>
      </section>
    </div>
  `;
}

/* -------------------- SUB-ABA: QUADRO PERSONALIZÁVEL DE AUTOCONHECIMENTO -------------------- */
function renderAutoconhecimentoSubTab() {
  const blocks = state.vida.selfKnowledge || [];
  const prompt = getDailyReflectionPrompt();
  const log = state.vida.selfReflectionLog || [];
  const todayAns = log.find(x => x.date === todayISO());

  return `
    <section class="panel panel-hero">
      <div class="between mb-3" style="flex-wrap:wrap;gap:8px">
        <div>
          <div class="sec-kicker">Seu Manual Pessoal · Inspirado em Stoic, Daylio & Notion Life OS</div>
          <div class="sec-title">Quadro de Autoconhecimento</div>
          <div class="sec-sub">Monte seu painel de valores, energia, gatilhos, limites e mantras para consultar nos dias difíceis ou se inspirar.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="sk-add">+ Novo Bloco</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="sk-presets">✨ Ideias Prontas</button>
        </div>
      </div>

      <!-- PERGUNTA DE REFLEXÃO DO DIA -->
      <div class="card col mb-3" style="border-color:var(--primary-line);background:var(--primary-soft);gap:8px">
        <div class="between">
          <span class="tiny mono primary bold">PERGUNTA DE REFLEXÃO DE HOJE</span>
          <span class="tiny dim mono">${fmtShortDate(todayISO())}</span>
        </div>
        <div class="small bold" style="font-size:14px">${esc(prompt)}</div>
        ${todayAns ? `
          <div class="small muted" style="padding:8px 10px;background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-sm);white-space:pre-line">${esc(todayAns.answer)}</div>
          <div class="row-wrap">
            <button type="button" class="btn btn-xs btn-ghost" data-action="sk-answer-prompt">✎ Editar resposta de hoje</button>
          </div>
        ` : `
          <div class="row-wrap">
            <button type="button" class="btn btn-xs btn-primary" data-action="sk-answer-prompt">Responder aqui</button>
            <button type="button" class="btn btn-xs btn-ghost" data-action="sk-prompt-to-diary">Enviar p/ Cadernos →</button>
          </div>
        `}
      </div>

      <!-- BLOCOS PERSONALIZÁVEIS -->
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
                <div class="row" style="gap:2px">
                  <button type="button" class="btn btn-icon" data-action="sk-move" data-id="${esc(blk.id)}" data-dir="-1" aria-label="Subir">↑</button>
                  <button type="button" class="btn btn-icon" data-action="sk-move" data-id="${esc(blk.id)}" data-dir="1" aria-label="Descer">↓</button>
                  <button type="button" class="btn btn-icon" data-action="sk-edit" data-id="${esc(blk.id)}" aria-label="Editar">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="sk-del" data-id="${esc(blk.id)}" aria-label="Excluir">✕</button>
                </div>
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
                    <span class="badge" style="border-color:color-mix(in srgb, ${esc(color)} 55%, var(--border));color:${esc(color)};background:color-mix(in srgb, ${esc(color)} 12%, transparent);padding:4px 9px;font-size:11px">${esc(tag)}</span>
                  `).join('') || `<span class="tiny dim">Edite para adicionar tags/itens.</span>`}
                </div>
              ` : ''}

              ${blk.kind === 'split' ? `
                <div class="grid-2" style="gap:8px">
                  <div style="padding:8px 10px;background:var(--bg);border:1px solid var(--border-soft);border-radius:var(--radius-sm)">
                    <div class="tiny mono bold" style="color:${esc(color)};margin-bottom:5px">${esc(blk.leftLabel || 'Lado A')}</div>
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
        }).join('') || `<p class="small muted">Seu quadro está vazio — clique em <strong>+ Novo Bloco</strong> ou <strong>✨ Ideias Prontas</strong>.</p>`}
      </div>

      ${log.length > 1 ? `
        <details class="card mt-3">
          <summary class="tiny mono muted bold" style="cursor:pointer">HISTÓRICO DE REFLEXÕES (${log.length})</summary>
          <div class="col mt-2" style="gap:6px">
            ${log.slice(0, 8).map(entry => `
              <div style="padding:8px 10px;border-left:2px solid var(--primary);background:var(--bg)">
                <div class="tiny mono dim">${fmtShortDate(entry.date)} · ${esc(entry.prompt)}</div>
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
        <p class="tiny muted">Escolha qualquer modelo pronto para adicionar ao seu Quadro de Autoconhecimento e personalizar depois.</p>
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

/* -------------------- SUB-ABA 1: EVENTOS & PRESENTES -------------------- */
function renderEventosSubTab() {
  const filter = state.ui.eventFilter || 'Todos';
  const events = state.vida.events || [];
  const filtered = events.filter(ev => filter === 'Todos' || ev.occasion === filter || ev.type === filter);
  const plannedBudget = events
    .filter(item => item.status !== 'Feito')
    .reduce((sum, item) => sum + (Number(item.budget) || 0), 0);

  return `
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Planejador de Ocasiões & Protagonismo · Previsto: ${money(plannedBudget)}</div>
          <div class="sec-title">Eventos, Saídas & Presentes</div>
          <div class="sec-sub">Clique em qualquer plano com data para ver a previsão do tempo daquele dia + roteiro e Google Maps.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="ev-ai-discover">✨ Descobrir com IA</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="ev-add">+ Novo Plano</button>
        </div>
      </div>

      <div class="row-wrap mb-3">
        ${['Todos', 'Encontro', 'Amigos', 'Família', 'Presente', 'Viagem'].map(cat => `
          <button type="button" class="btn btn-xs ${filter === cat ? 'btn-cyan' : 'btn-ghost'}" data-action="ev-filter" data-cat="${cat}">${cat}</button>
        `).join('')}
      </div>

      <div class="grid-2">
        ${filtered.map(ev => {
          const imgHref = safeHref(ev.imageUrl);
          const mapsHref = buildMapsHref(ev);
          const totalCk = (ev.checklist || []).length;
          const doneCk = (ev.checklist || []).filter(c => c.done).length;

          return `
            <article class="card ${ev.status === 'Feito' ? 'done-card' : ''} col" style="gap:8px">
              ${imgHref ? `<img src="${esc(imgHref)}" alt="${esc(ev.title)}" class="event-thumb" loading="lazy">` : ''}
              <div class="between" style="align-items:flex-start">
                <button type="button" class="col flex-1" style="background:none;border:none;text-align:left;cursor:pointer;padding:0;gap:3px" data-action="ev-open" data-id="${esc(ev.id)}">
                  <div class="row-wrap">
                    <span class="badge badge-cyan">${esc(ev.occasion || 'Ocasião')}</span>
                    <span class="badge">${esc(ev.type || 'Passeio')}</span>
                    <span class="tiny mono ${ev.status === 'Confirmado' ? 'primary' : 'dim'}">${esc(ev.status)}</span>
                  </div>
                  <strong class="small" style="font-size:15px">${esc(ev.title)}</strong>
                  ${ev.placeName ? `<span class="tiny muted">📍 ${esc(ev.placeName)}${ev.address ? ` · ${esc(ev.address)}` : ''}</span>` : ''}
                </button>
                <div class="row" style="gap:0">
                  <button type="button" class="btn btn-icon" data-action="ev-edit" data-id="${esc(ev.id)}" aria-label="Editar">✎</button>
                  <button type="button" class="btn btn-icon danger" data-action="ev-del" data-id="${esc(ev.id)}" aria-label="Excluir">✕</button>
                </div>
              </div>

              <div class="between tiny mono muted">
                <button type="button" class="btn btn-xs btn-ghost" style="padding:2px 7px" data-action="ev-open" data-id="${esc(ev.id)}">
                  ${ev.date ? `📅 ${fmtShortDate(ev.date)}${ev.time ? ` ${ev.time}` : ''} · Ver clima 🌤️` : '📅 Definir data'}
                </button>
                <span>${money(ev.budget)}${totalCk ? ` · ${doneCk}/${totalCk}` : ''}</span>
              </div>

              <div class="between">
                <div class="row-wrap" style="gap:4px">
                  ${mapsHref ? `<a class="btn btn-xs btn-ghost" href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer">📍 Maps ↗</a>` : ''}
                  ${safeHref(ev.linkUrl) ? `<a class="btn btn-xs btn-ghost" href="${esc(safeHref(ev.linkUrl))}" target="_blank" rel="noopener noreferrer">Link ↗</a>` : ''}
                </div>
                <button type="button" class="btn btn-xs btn-cyan" data-action="ev-open" data-id="${esc(ev.id)}">Abrir roteiro →</button>
              </div>
            </article>
          `;
        }).join('') || `<p class="small muted">Nenhum plano salvo neste filtro.</p>`}
      </div>
    </section>
  `;
}

/* -------------------- SUB-ABA 2: ESTANTES EDITORIAL & FUNCIONAL -------------------- */
function renderEstantesSubTab() {
  const typeFilter = state.ui.shelfTypeFilter || 'Todos';
  const statusFilter = state.ui.shelfStatusFilter || 'Todos';
  const items = state.vida.mediaItems || [];
  const filtered = items.filter(it =>
    (typeFilter === 'Todos' || it.type === typeFilter) &&
    (statusFilter === 'Todos' || it.status === statusFilter)
  );

  const consumingCount = items.filter(i => i.status === 'Consumindo').length;
  const doneCount = items.filter(i => i.status === 'Concluído').length;
  const queueCount = items.filter(i => i.status === 'Na fila').length;

  return `
    <!-- CABEÇALHO EDITORIAL DA ESTANTE -->
    <section class="panel panel-hero">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Acervo Pessoal · ${consumingCount} consumindo · ${queueCount} na fila · ${doneCount} concluídos</div>
          <div class="sec-title">Estantes & Mídias</div>
          <div class="sec-sub">Busque livros, filmes, séries, animes e mangás com capas reais ou sincronize seus trackers externos.</div>
        </div>
        <div class="row-wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="media-search-add">🔍 Buscar & Adicionar</button>
          <button type="button" class="btn btn-sm btn-cyan" data-action="open-trackers-modal">⇄ Trackers & Links</button>
        </div>
      </div>

      <!-- Barra limpa de links externos -->
      ${(state.vida.shelfLinks || []).length ? `
        <div class="row-wrap">
          <span class="tiny mono dim">ESTANTES EXTERNAS:</span>
          ${state.vida.shelfLinks.map(link => {
            const href = safeHref(link.url);
            return href
              ? `<a class="btn btn-xs btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(link.label)} ↗</a>`
              : '';
          }).join('')}
        </div>
      ` : ''}
    </section>

    <!-- FILTROS + GRADE VISUAL DE CAPAS (BOOKSHELF) -->
    <section class="panel">
      <div class="between mb-2">
        <div class="row-wrap">
          ${MEDIA_TYPES.map(t => `
            <button type="button" class="btn btn-xs ${typeFilter === t ? 'btn-primary' : 'btn-ghost'}" data-action="media-type-filter" data-type="${t}">${t}</button>
          `).join('')}
        </div>
        <button type="button" class="btn btn-xs btn-ghost" data-action="media-add">+ Manual</button>
      </div>

      <div class="row-wrap mb-4">
        ${MEDIA_STATUSES.map(s => `
          <button type="button" class="btn btn-xs ${statusFilter === s ? 'btn-cyan' : 'btn-ghost'}" data-action="media-status-filter" data-status="${s}">${s}</button>
        `).join('')}
      </div>

      <div class="shelf-grid">
        ${filtered.map(item => {
          const cover = safeHref(item.coverUrl);
          const href = safeHref(item.url);
          const pct = item.total > 0
            ? Math.min(100, Math.round((item.progress / item.total) * 100))
            : (item.status === 'Concluído' ? 100 : 0);
          const progText = item.total > 0
            ? `${item.progress}/${item.total} ${item.unit || ''}`
            : (item.progress > 0 ? `${item.progress} ${item.unit || ''}` : item.status);

          return `
            <article class="shelf-card ${item.status === 'Concluído' ? 'done' : ''}">
              <div class="shelf-poster" data-action="media-edit" data-id="${esc(item.id)}" role="button" tabindex="0" title="Clique para editar detalhes">
                ${cover
                  ? `<img src="${esc(cover)}" alt="${esc(item.title)}" loading="lazy" onerror="this.style.display='none'">`
                  : ''
                }
                <div class="shelf-poster-fallback">
                  <span class="mono tiny primary">${esc(item.type)}</span>
                  <strong class="shelf-poster-title">${esc(item.title)}</strong>
                </div>
                <span class="shelf-type-pill">${esc(item.type)}</span>
                ${item.rating > 0 ? `<span class="shelf-rating-pill">★ ${item.rating}</span>` : ''}
                ${pct > 0 ? `<div class="shelf-prog"><i style="width:${pct}%"></i></div>` : ''}
              </div>

              <div class="shelf-body">
                <div class="shelf-title" title="${esc(item.title)}">${esc(item.title)}</div>
                <div class="between tiny mono muted">
                  <span>${esc(progText)}</span>
                  ${href ? `<a class="primary" style="text-decoration:none" href="${esc(href)}" target="_blank" rel="noopener noreferrer">↗</a>` : ''}
                </div>

                <div class="shelf-controls">
                  <select class="select tiny" style="padding:3px 5px" aria-label="Status de ${esc(item.title)}" data-action="media-quick-status" data-id="${esc(item.id)}">
                    ${MEDIA_STATUSES.slice(1).map(st => `<option ${item.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                  <div class="row" style="gap:3px">
                    <button type="button" class="btn btn-xs btn-ghost" data-action="media-step" data-id="${esc(item.id)}" data-delta="-1" aria-label="Diminuir">−</button>
                    <button type="button" class="btn btn-xs btn-primary flex-1" data-action="media-step" data-id="${esc(item.id)}" data-delta="1">+1</button>
                    <button type="button" class="btn btn-icon danger" style="width:22px;height:22px" data-action="media-del" data-id="${esc(item.id)}" aria-label="Remover">✕</button>
                  </div>
                </div>
              </div>
            </article>
          `;
        }).join('') || `<p class="small muted">Sua estante está vazia neste filtro. Clique em <strong>🔍 Buscar & Adicionar</strong> para montar seu acervo!</p>`}
      </div>
    </section>
  `;
}

/* -------------------- SUB-ABA 3: FINANÇAS -------------------- */
function renderFinancasSubTab() {
  const monthlyTotal = state.subs
    .filter(sub => sub.using)
    .reduce((sum, sub) => sum + (Number(sub.price) || 0), 0);
  const totalSaved = state.impulseHistory
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);

  return `
    <div class="grid-2">
      <section class="panel">
        <div class="between mb-3">
          <div>
            <div class="sec-kicker">Gastos recorrentes</div>
            <div class="sec-title">Assinaturas</div>
            <div class="tiny mono primary mt-1">${money(monthlyTotal)}/mês · ${money(monthlyTotal * 12)}/ano</div>
          </div>
          <button type="button" class="btn btn-sm btn-primary" data-action="sub-add">+ Assinatura</button>
        </div>

        <div class="col">
          ${state.subs.map(sub => `
            <div class="card between">
              <div>
                <div class="small ${sub.using ? 'bold' : 'strike'}">${esc(sub.name)}</div>
                <div class="tiny muted">${money(sub.price)} · dia ${sub.day}${sub.category ? ` · ${esc(sub.category)}` : ''}</div>
              </div>
              <div class="row" style="gap:4px">
                <button type="button" class="btn btn-xs ${sub.using ? 'btn-cyan' : 'btn-ghost'}" data-action="sub-toggle" data-id="${esc(sub.id)}">
                  ${sub.using ? 'Ativa' : 'Pausada'}
                </button>
                <button type="button" class="btn btn-icon" data-action="sub-edit" data-id="${esc(sub.id)}" aria-label="Editar assinatura">✎</button>
                <button type="button" class="btn btn-icon danger" data-action="sub-del" data-id="${esc(sub.id)}" aria-label="Excluir assinatura">✕</button>
              </div>
            </div>
          `).join('') || `<p class="small muted">Nenhuma assinatura cadastrada.</p>`}
        </div>
      </section>

      <section class="panel">
        <div class="between mb-3">
          <div>
            <div class="sec-kicker">Autocontrole financeiro</div>
            <div class="sec-title">Freio de Impulso</div>
            <div class="tiny mono primary mt-1">Total economizado: ${money(totalSaved)}</div>
          </div>
          <button type="button" class="btn btn-sm btn-rose" data-action="open-impulse-modal">■ Abrir Freio</button>
        </div>

        <div class="col">
          ${state.impulseHistory.map(entry => `
            <div class="card between">
              <div>
                <div class="small bold">${esc(entry.label)}</div>
                <div class="tiny muted">${fmtShortDate(entry.date)} · <span class="primary">${money(entry.amount)}</span></div>
              </div>
              <button type="button" class="btn btn-icon danger" data-action="imp-del" data-id="${esc(entry.id)}" aria-label="Excluir registro">✕</button>
            </div>
          `).join('') || `<p class="small muted">Use o Freio de Impulso antes de compras fora do plano.</p>`}
        </div>
      </section>
    </div>
  `;
}

export function renderVida(renderFn = () => {}) {
  const sub = state.subTabs.vida || 'hoje';
  const nav = renderSubNav(sub);
  if (sub === 'hoje') return nav + renderVidaTodaySubTab();
  if (sub === 'autoconhecimento') return nav + renderAutoconhecimentoSubTab();
  if (sub === 'saude') return nav + renderSaudeSection();
  if (sub === 'tracker') return nav + renderTrackerSection();
  if (sub === 'estantes') return nav + renderEstantesSubTab();
  if (sub === 'financas') return nav + renderFinancasSubTab();
  return nav + renderEventosSubTab();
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
        <p class="tiny muted">Busca lugares reais na sua cidade na hora (mesmo sem chave de IA) e, com Gemini configurado, cria roteiros e Plano B completos.</p>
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
        <p class="tiny muted">Busca gratuita online em AniList (Animes/Mangás), Open Library (Livros), TVMaze (Séries) e iTunes (Filmes) com capa e total de episódios/páginas.</p>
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

  timerId = setInterval(() => {
    secondsLeft--;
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
  }, 1000);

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
    confirmModal('Excluir Plano', 'Remover este evento/presente?', () => {
      state.vida.events = state.vida.events.filter(x => x.id !== el.dataset.id);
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
  'media-add': (_, render) => openMediaModal(null, render),
  'media-edit': (el, render) => openMediaModal(state.vida.mediaItems.find(x => x.id === el.dataset.id), render),
  'media-del': (el, render) => {
    state.vida.mediaItems = state.vida.mediaItems.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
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
    state.diary.unshift({
      id: uid('d'),
      book: state.diaryBooks[0]?.id || 'noite',
      title: `Reflexão · ${fmtShortDate(todayISO())}`,
      mood: 'Inspirado',
      tags: ['autoconhecimento'],
      favorite: false,
      content: `${prompt}\n\n`,
      date: todayISO(),
      updatedAt: todayISO()
    });
    state.activeTab = '05';
    state.subTabs.diary = 'hoje';
    saveState();
    render();
    toast('Pergunta enviada para Cadernos!', 'emerald');
  },

  /* --- Finanças --- */
  'sub-toggle': (el, render) => {
    const sub = state.subs.find(x => x.id === el.dataset.id);
    if (!sub) return;
    sub.using = !sub.using;
    saveState();
    render();
  },
  'sub-add': (_, render) => openSubscriptionModal(null, render),
  'sub-edit': (el, render) => openSubscriptionModal(state.subs.find(x => x.id === el.dataset.id), render),
  'sub-del': (el, render) => {
    state.subs = state.subs.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
  },
  'open-impulse-modal': (_, render) => openImpulseModal(render),
  'imp-del': (el, render) => {
    state.impulseHistory = state.impulseHistory.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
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
