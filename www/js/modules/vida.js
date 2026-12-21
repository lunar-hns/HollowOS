import { state, saveState } from '../state.js';
import { uid, esc, safeHref, todayISO, fmtShortDate, money, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal, confirmModal } from '../ui.js';
import {
  hasGeminiKey,
  callGeminiAPI,
  openGeminiWebWithPrompt,
  buildEventPlannerPrompt,
  buildEventPlannerJsonPrompt
} from '../services/ai.js';
import { fetchAniListUserMedia, fetchMalUserFavorites, parseTrackerCsv } from '../services/trackers.js';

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

/* -------------------- SUB-NAV -------------------- */
function renderSubNav(sub) {
  return `
    <div class="sub-tabs" role="tablist" aria-label="Visões da aba Vida">
      <button type="button" role="tab" aria-selected="${sub === 'eventos'}" class="sub-tab ${sub === 'eventos' ? 'active' : ''}" data-action="vida-sub" data-sub="eventos">Eventos & Presentes</button>
      <button type="button" role="tab" aria-selected="${sub === 'estantes'}" class="sub-tab ${sub === 'estantes' ? 'active' : ''}" data-action="vida-sub" data-sub="estantes">Estantes & Mídias</button>
      <button type="button" role="tab" aria-selected="${sub === 'financas'}" class="sub-tab ${sub === 'financas' ? 'active' : ''}" data-action="vida-sub" data-sub="financas">Finanças & Controle</button>
    </div>
  `;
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
          <div class="sec-sub">Encontros, amigos, família ou presentes: planeje local, mapa, roteiro e Plano B com ajuda da IA.</div>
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
                <span>${ev.date ? `${fmtShortDate(ev.date)}${ev.time ? ` ${ev.time}` : ''}` : 'Data a definir'} · ${money(ev.budget)}</span>
                ${totalCk ? `<span>Checklist ${doneCk}/${totalCk}</span>` : ''}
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
        }).join('') || `<p class="small muted">Nenhum plano salvo neste filtro. Use "✨ Descobrir com IA" para ter ideias certeiras!</p>`}
      </div>
    </section>
  `;
}

/* -------------------- SUB-ABA 2: ESTANTES & MÍDIAS -------------------- */
function renderEstantesSubTab() {
  const typeFilter = state.ui.shelfTypeFilter || 'Todos';
  const statusFilter = state.ui.shelfStatusFilter || 'Todos';
  const items = state.vida.mediaItems || [];
  const filtered = items.filter(it =>
    (typeFilter === 'Todos' || it.type === typeFilter) &&
    (statusFilter === 'Todos' || it.status === statusFilter)
  );
  const cfg = state.vida.trackerConfig || {};

  return `
    <!-- LINKS RÁPIDOS DAS ESTANTES -->
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Acesso direto às suas estantes</div>
          <div class="sec-title">Links de Estantes & Perfis</div>
          <div class="sec-sub">Adicione os links das suas estantes externas (ex.: site pessoal, Letterboxd, AniList, Backloggd, Skoob).</div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-action="slink-add">+ Link Estante</button>
      </div>

      <div class="row-wrap">
        ${(state.vida.shelfLinks || []).map(link => {
          const href = safeHref(link.url);
          return `
            <div class="row" style="border:1px solid var(--border);background:var(--card);padding:4px 8px;gap:6px">
              ${href
                ? `<a class="small primary" style="text-decoration:none" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(link.label)} ↗</a>`
                : `<span class="small muted">${esc(link.label)}</span>`
              }
              <button type="button" class="btn btn-icon" style="width:20px;height:20px" data-action="slink-edit" data-id="${esc(link.id)}" aria-label="Editar link">✎</button>
              <button type="button" class="btn btn-icon danger" style="width:20px;height:20px" data-action="slink-del" data-id="${esc(link.id)}" aria-label="Excluir link">✕</button>
            </div>
          `;
        }).join('') || `<p class="tiny muted">Nenhum atalho configurado.</p>`}
      </div>
    </section>

    <!-- CONECTAR TRACKERS -->
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Importação & Sincronização Real</div>
          <div class="sec-title">Conectar Trackers</div>
          <div class="sec-sub">Puxe automaticamente suas listas do AniList/MAL direto no app ou importe CSV do Letterboxd/Goodreads.</div>
        </div>
        <label class="btn btn-sm btn-ghost" style="cursor:pointer">
          Importar CSV
          <input type="file" accept=".csv,text/csv" class="hidden" data-action="tracker-import-csv">
        </label>
      </div>

      <div class="grid-2">
        <div class="card col">
          <div class="label mb-0">AniList (Animes & Mangás — Sync completo)</div>
          <div class="row">
            <input class="input flex-1" id="tr-anilist-user" value="${esc(cfg.anilistUser || '')}" placeholder="Seu username no AniList">
            <button type="button" class="btn btn-sm btn-primary" data-action="tracker-sync-anilist">↻ Sincronizar</button>
          </div>
        </div>

        <div class="card col">
          <div class="label mb-0">MyAnimeList (Favoritos via Jikan)</div>
          <div class="row">
            <input class="input flex-1" id="tr-mal-user" value="${esc(cfg.malUser || '')}" placeholder="Seu username no MAL">
            <button type="button" class="btn btn-sm btn-cyan" data-action="tracker-sync-mal">↻ Importar</button>
          </div>
        </div>
      </div>
    </section>

    <!-- ESTANTE UNIFICADA -->
    <section class="panel">
      <div class="between mb-3">
        <div>
          <div class="sec-kicker">Tudo em um só lugar · ${items.length} títulos</div>
          <div class="sec-title">Minha Estante Unificada</div>
        </div>
        <button type="button" class="btn btn-sm btn-primary" data-action="media-add">+ Adicionar Mídia</button>
      </div>

      <div class="row-wrap mb-2">
        ${MEDIA_TYPES.map(t => `
          <button type="button" class="btn btn-xs ${typeFilter === t ? 'btn-cyan' : 'btn-ghost'}" data-action="media-type-filter" data-type="${t}">${t}</button>
        `).join('')}
      </div>
      <div class="row-wrap mb-3">
        ${MEDIA_STATUSES.map(s => `
          <button type="button" class="btn btn-xs ${statusFilter === s ? 'btn-primary' : 'btn-ghost'}" data-action="media-status-filter" data-status="${s}">${s}</button>
        `).join('')}
      </div>

      <div class="grid-2">
        ${filtered.map(item => {
          const cover = safeHref(item.coverUrl);
          const href = safeHref(item.url);
          const progText = item.total > 0 ? `${item.progress}/${item.total} ${item.unit || ''}` : (item.progress > 0 ? `${item.progress} ${item.unit || ''}` : '');
          const pct = item.total > 0 ? Math.min(100, Math.round((item.progress / item.total) * 100)) : (item.status === 'Concluído' ? 100 : 0);

          return `
            <div class="card ${item.status === 'Concluído' ? 'done-card' : ''} row" style="align-items:flex-start;gap:12px">
              ${cover ? `<img src="${esc(cover)}" alt="" class="media-cover" loading="lazy">` : ''}
              <div class="col flex-1" style="gap:6px">
                <div class="between" style="align-items:flex-start">
                  <div>
                    <div class="row-wrap" style="gap:4px">
                      <span class="badge">${esc(item.type)}</span>
                      <span class="badge ${item.status === 'Consumindo' ? 'badge-cyan' : ''}">${esc(item.status)}</span>
                      ${item.rating > 0 ? `<span class="tiny mono amber">★ ${item.rating}/10</span>` : ''}
                    </div>
                    <div class="small bold mt-1">${esc(item.title)}</div>
                  </div>
                  <div class="row" style="gap:0">
                    <button type="button" class="btn btn-icon" data-action="media-edit" data-id="${esc(item.id)}" aria-label="Editar">✎</button>
                    <button type="button" class="btn btn-icon danger" data-action="media-del" data-id="${esc(item.id)}" aria-label="Excluir">✕</button>
                  </div>
                </div>

                ${(item.total > 0 || item.status === 'Consumindo') ? `
                  <div>
                    <div class="between tiny mono muted mb-1">
                      <span>${esc(progText || 'Em andamento')}</span>
                      ${item.source && item.source !== 'manual' ? `<span class="dim">${esc(item.source)}</span>` : ''}
                    </div>
                    ${item.total > 0 ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ''}
                  </div>
                ` : ''}

                <div class="row-wrap" style="gap:4px">
                  ${item.status !== 'Concluído' ? `<button type="button" class="btn btn-xs btn-primary" data-action="media-step" data-id="${esc(item.id)}" data-delta="1">+1 ${esc(item.unit || 'progresso')}</button>` : ''}
                  ${item.status !== 'Concluído' ? `<button type="button" class="btn btn-xs btn-ghost" data-action="media-finish" data-id="${esc(item.id)}">Concluir ✓</button>` : ''}
                  ${href ? `<a class="btn btn-xs btn-ghost" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('') || `<p class="small muted">Nenhum título encontrado neste filtro.</p>`}
      </div>
    </section>
  `;
}

/* -------------------- SUB-ABA 3: FINANÇAS & CONTROLE (ASSINATURAS + FREIO) -------------------- */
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
          `).join('') || `<p class="small muted">Use o Freio de Impulso antes de compras por emoção para acumular economia aqui.</p>`}
        </div>
      </section>
    </div>
  `;
}

export function renderVida() {
  const sub = state.subTabs.vida || 'eventos';
  const nav = renderSubNav(sub);
  if (sub === 'estantes') return nav + renderEstantesSubTab();
  if (sub === 'financas') return nav + renderFinancasSubTab();
  return nav + renderEventosSubTab();
}

/* -------------------- MODAIS: EVENTOS & IA -------------------- */
function openEventDetailModal(ev, render) {
  const imgHref = safeHref(ev.imageUrl);
  const mapsHref = buildMapsHref(ev);
  const linkHref = safeHref(ev.linkUrl);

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
          ${ev.date ? `<span class="badge">${fmtShortDate(ev.date)}${ev.time ? ` · ${ev.time}` : ''}</span>` : ''}
        </div>

        ${(ev.placeName || ev.address) ? `
          <div class="card">
            <div class="label mb-1">Local</div>
            <div class="small bold">${esc(ev.placeName || 'Local')}</div>
            ${ev.address ? `<div class="tiny muted mt-1">${esc(ev.address)}</div>` : ''}
            <div class="row-wrap mt-2">
              ${mapsHref ? `<a class="btn btn-xs btn-primary" href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer">📍 Abrir no Google Maps ↗</a>` : ''}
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
          `).join('') || `<p class="tiny dim">Sem checklist ainda — clique em "+ Itens padrão" ou edite o plano.</p>`}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>
      <button type="button" class="btn btn-primary" id="evd-edit">✎ Editar Plano</button>
    `
  );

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
      <div class="field"><label class="label">Título</label><input class="input" id="fev-t" value="${esc(ev ? ev.title : '')}" placeholder="Ex: Jantar surpresa, Aniversário de amigo, Presente"></div>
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
        <div class="field"><label class="label">Data</label><input class="input" type="date" id="fev-d" value="${esc(ev ? ev.date : '')}"></div>
        <div class="field"><label class="label">Horário</label><input class="input" id="fev-hr" value="${esc(ev ? ev.time : '')}" placeholder="19:30"></div>
        <div class="field"><label class="label">Orçamento (R$)</label><input class="input" type="number" min="0" id="fev-b" value="${esc(ev ? ev.budget : 0)}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Nome do local / loja</label><input class="input" id="fev-pl" value="${esc(ev ? ev.placeName : '')}" placeholder="Ex: Cafeteria Central"></div>
        <div class="field"><label class="label">Endereço / Bairro</label><input class="input" id="fev-ad" value="${esc(ev ? ev.address : '')}"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label class="label">Link Google Maps (opcional)</label><input class="input" id="fev-mp" value="${esc(ev ? ev.mapsUrl : '')}" placeholder="https://maps.google.com/..."></div>
        <div class="field"><label class="label">Link site / Instagram / loja</label><input class="input" id="fev-lk" value="${esc(ev ? ev.linkUrl : '')}" placeholder="https://..."></div>
      </div>
      <div class="field"><label class="label">URL da Imagem de referência (opcional)</label><input class="input" id="fev-im" value="${esc(ev ? ev.imageUrl : '')}" placeholder="https://...jpg"></div>
      <div class="field"><label class="label">Roteiro / Plano B / Observações</label><textarea class="textarea" id="fev-no">${esc(ev ? ev.notes : '')}</textarea></div>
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
      date: document.getElementById('fev-d').value,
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
    '✨ Descobrir Locais, Presentes & Roteiro com IA',
    `
      <div class="col">
        <p class="tiny muted">Informe a cidade, ocasião e orçamento. A IA cria opções concretas com roteiro, checklist de protagonista e links do Google Maps.</p>
        <div class="grid-2">
          <div class="field mb-0"><label class="label">Cidade / Bairro</label><input class="input" id="eai-city" value="${esc(state.userCity || '')}" placeholder="Ex: Curitiba, PR"></div>
          <div class="field mb-0"><label class="label">Orçamento aprox. (R$)</label><input class="input" type="number" id="eai-bud" value="150"></div>
        </div>
        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Ocasião</label>
            <select class="select" id="eai-occ">${EVENT_OCCASIONS.map(o => `<option>${o}</option>`).join('')}</select>
          </div>
          <div class="field mb-0">
            <label class="label">Tipo</label>
            <select class="select" id="eai-typ">${EVENT_TYPES.map(t => `<option>${t}</option>`).join('')}</select>
          </div>
        </div>
        <div class="field mb-0"><label class="label">Vibe / Preferências (opcional)</label><input class="input" id="eai-vibe" placeholder="Ex: lugar tranquilo para conversar, café diferente, presente criativo"></div>
        <div id="eai-results" class="col"></div>
      </div>
    `,
    `
      <button type="button" class="btn btn-ghost" data-action="close-modal">Fechar</button>
      <button type="button" class="btn btn-cyan" id="eai-web">✨ Abrir no Gemini Web</button>
      ${hasGeminiKey() ? `<button type="button" class="btn btn-primary" id="eai-run">⚡ Gerar aqui</button>` : ''}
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
  if (runBtn) {
    runBtn.onclick = async () => {
      const p = readParams();
      if (p.city && !state.userCity) {
        state.userCity = p.city;
        saveState();
      }
      runBtn.disabled = true;
      runBtn.textContent = 'Pesquisando...';
      const out = document.getElementById('eai-results');
      out.innerHTML = `<p class="tiny muted">Montando roteiros certeiros...</p>`;
      try {
        const res = await callGeminiAPI(buildEventPlannerJsonPrompt(p), { expectJson: true });
        const list = Array.isArray(res?.suggestions) ? res.suggestions : [];
        if (!list.length) throw new Error('Sem sugestões retornadas.');

        out.innerHTML = list.map((s, idx) => {
          const q = encodeURIComponent(s.searchQuery || `${s.placeName || s.title} ${p.city}`);
          const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${q}`;
          const imgSearchUrl = `https://www.google.com/search?tbm=isch&q=${q}`;
          return `
            <div class="card col" style="gap:6px">
              <div class="between">
                <strong class="small">${esc(s.title)}</strong>
                <span class="badge">${money(s.budget)}</span>
              </div>
              <div class="tiny primary">📍 ${esc(s.placeName || '')}${s.address ? ` · ${esc(s.address)}` : ''}</div>
              <p class="tiny muted">${esc(s.notes || '')}</p>
              <div class="row-wrap">
                <a class="btn btn-xs btn-ghost" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">Maps ↗</a>
                <a class="btn btn-xs btn-ghost" href="${imgSearchUrl}" target="_blank" rel="noopener noreferrer">Ver fotos ↗</a>
                <button type="button" class="btn btn-xs btn-primary" data-save-sugg="${idx}">+ Salvar este plano</button>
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
              title: s.title || 'Plano IA',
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
            toast('Plano adicionado em Eventos & Presentes!', 'emerald');
          };
        });
      } catch (err) {
        out.innerHTML = `<p class="tiny danger">${esc(err.message || 'Erro na IA.')}</p>`;
      } finally {
        runBtn.disabled = false;
        runBtn.textContent = '⚡ Gerar aqui';
      }
    };
  }
}

/* -------------------- MODAIS: ESTANTES, ASSINATURAS & FREIO -------------------- */
function openShelfLinkModal(link, render) {
  openModal(
    link ? 'Editar Link de Estante' : 'Novo Link de Estante',
    `
      <div class="field"><label class="label">Nome da Estante</label><input class="input" id="fsl-l" value="${esc(link ? link.label : '')}" placeholder="Ex: Minha Estante de Filmes, AniList, hollowns.com"></div>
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
    item ? 'Editar Mídia' : 'Adicionar à Estante',
    `
      <div class="field"><label class="label">Título</label><input class="input" id="fmd-t" value="${esc(item ? item.title : '')}"></div>
      <div class="grid-2">
        <div class="field">
          <label class="label">Tipo</label>
          <select class="select" id="fmd-ty">
            ${MEDIA_TYPES.slice(1).map(t => `<option ${item?.type === t ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label">Status</label>
          <select class="select" id="fmd-st">
            ${MEDIA_STATUSES.slice(1).map(s => `<option ${item?.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="grid-4">
        <div class="field"><label class="label">Atual</label><input class="input" type="number" min="0" id="fmd-p" value="${esc(item ? item.progress : 0)}"></div>
        <div class="field"><label class="label">Total</label><input class="input" type="number" min="0" id="fmd-tot" value="${esc(item ? item.total : 0)}"></div>
        <div class="field"><label class="label">Unidade</label><input class="input" id="fmd-u" value="${esc(item ? item.unit : 'ep')}" placeholder="ep/cap/pág"></div>
        <div class="field"><label class="label">Nota (0-10)</label><input class="input" type="number" min="0" max="10" id="fmd-r" value="${esc(item ? item.rating : 0)}"></div>
      </div>
      <div class="grid-2">
        <div class="field mb-0"><label class="label">Link externo (opcional)</label><input class="input" id="fmd-url" value="${esc(item ? item.url : '')}" placeholder="https://..."></div>
        <div class="field mb-0"><label class="label">URL da capa (opcional)</label><input class="input" id="fmd-cov" value="${esc(item ? item.coverUrl : '')}" placeholder="https://..."></div>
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
        <div class="field"><label class="label">Categoria</label><input class="input" id="fsb-c" value="${esc(sub ? sub.category : 'Serviço')}" placeholder="Educação, Streaming, Cloud"></div>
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

  /* --- Estantes & Trackers --- */
  'slink-add': (_, render) => openShelfLinkModal(null, render),
  'slink-edit': (el, render) => openShelfLinkModal(state.vida.shelfLinks.find(x => x.id === el.dataset.id), render),
  'slink-del': (el, render) => {
    state.vida.shelfLinks = state.vida.shelfLinks.filter(x => x.id !== el.dataset.id);
    saveState();
    render();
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
    item.progress = (Number(item.progress) || 0) + (Number(el.dataset.delta) || 1);
    if (item.status === 'Na fila') item.status = 'Consumindo';
    if (item.total > 0 && item.progress >= item.total) {
      item.progress = item.total;
      item.status = 'Concluído';
      toast(`"${item.title}" concluído!`, 'emerald');
    }
    saveState();
    render();
  },
  'media-finish': (el, render) => {
    const item = state.vida.mediaItems.find(x => x.id === el.dataset.id);
    if (!item) return;
    item.status = 'Concluído';
    if (item.total > 0) item.progress = item.total;
    saveState();
    render();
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
  if (act !== 'tracker-import-csv' || !el.files?.[0]) return false;
  const reader = new FileReader();
  reader.onload = () => {
    const items = parseTrackerCsv(String(reader.result || ''));
    if (!items.length) {
      toast('CSV não reconhecido (suporta Letterboxd e Goodreads).', 'amber');
      return;
    }
    state.vida.mediaItems = [...items, ...(state.vida.mediaItems || [])];
    saveState();
    render();
    toast(`${items.length} itens importados do CSV!`, 'emerald');
  };
  reader.readAsText(el.files[0]);
  return true;
}
