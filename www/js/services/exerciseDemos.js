import { esc, safeHref, extractYouTubeId } from '../utils.js';
import { fdbFrames, getDefaultPoolEntryForName, searchExerciseMediaOnline } from './exercisePool.js';
import { state, saveState } from '../state.js';

const gifLookupCache = new Map();

/**
 * Demonstrações visuais híbridas:
 * 1) GIF/imagem salva pelo usuário (mediaUrl)
 * 2) Fotos reais animadas (0.jpg <-> 1.jpg) do free-exercise-db (fdbId)
 * 3) Fallback automático 100% offline em SVG biomecânico animado caso a imagem falhe ou esteja offline!
 */
const DEMO_META = {
  push: {
    label: 'Empurrar (Peito)',
    cue: 'Escápulas encaixadas, descida controlada (2–3s), empurre firme até próximo da falha.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="18" y1="92" x2="162" y2="92" stroke="var(--border-hi)" stroke-width="2"/>
        <rect x="40" y="72" width="100" height="8" fill="var(--muted-bg)" stroke="var(--border-hi)"/>
        <circle cx="52" cy="60" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
        <line x1="59" y1="64" x2="120" y2="66" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <g class="anim-press">
          <line x1="82" y1="64" x2="82" y2="34" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="58" y1="34" x2="106" y2="34" stroke="var(--primary)" stroke-width="4" stroke-linecap="round"/>
          <rect x="52" y="27" width="6" height="14" fill="var(--primary)"/>
          <rect x="106" y="27" width="6" height="14" fill="var(--primary)"/>
        </g>
      </svg>
    `
  },
  pushup: {
    label: 'Flexão / Paralelas',
    cue: 'Corpo alinhado em prancha, cotovelos a ~45° do tronco, amplitude completa.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="18" y1="92" x2="162" y2="92" stroke="var(--border-hi)" stroke-width="2"/>
        <g class="anim-pushup">
          <circle cx="50" cy="48" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
          <line x1="57" y1="53" x2="132" y2="78" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="132" y1="78" x2="146" y2="91" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="66" y1="58" x2="62" y2="91" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
        </g>
      </svg>
    `
  },
  shoulder: {
    label: 'Ombros / Elevação',
    cue: 'Tronco estável sem roubar com a lombar, controle a descida.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="25" y1="96" x2="155" y2="96" stroke="var(--border-hi)" stroke-width="2"/>
        <circle cx="90" cy="26" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
        <line x1="90" y1="33" x2="90" y2="68" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="90" y1="68" x2="78" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="90" y1="68" x2="102" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <g class="anim-raise-l">
          <line x1="90" y1="40" x2="54" y2="42" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="51" cy="42" r="4" fill="var(--primary)"/>
        </g>
        <g class="anim-raise-r">
          <line x1="90" y1="40" x2="126" y2="42" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="129" cy="42" r="4" fill="var(--primary)"/>
        </g>
      </svg>
    `
  },
  pull: {
    label: 'Puxada / Barra Fixa',
    cue: 'Inicie deprimindo escápulas, puxe com os cotovelos para baixo e segure 1s.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="35" y1="16" x2="145" y2="16" stroke="var(--border-hi)" stroke-width="4" stroke-linecap="round"/>
        <g class="anim-pullup">
          <circle cx="90" cy="44" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
          <line x1="90" y1="51" x2="90" y2="82" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="56" x2="68" y2="18" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="56" x2="112" y2="18" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="82" x2="82" y2="102" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="82" x2="98" y2="102" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        </g>
      </svg>
    `
  },
  row: {
    label: 'Remada (Costas)',
    cue: 'Coluna neutra, esmague as escápulas sem encolher os ombros.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="20" y1="95" x2="160" y2="95" stroke="var(--border-hi)" stroke-width="2"/>
        <circle cx="62" cy="36" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
        <line x1="68" y1="42" x2="108" y2="62" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="108" y1="62" x2="100" y2="94" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="108" y1="62" x2="122" y2="94" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <g class="anim-row">
          <line x1="80" y1="49" x2="80" y2="78" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <rect x="70" y="76" width="20" height="6" fill="var(--primary)"/>
        </g>
      </svg>
    `
  },
  curl: {
    label: 'Bíceps / Tríceps',
    cue: 'Cotovelos fixos ao lado do tronco, amplitude completa sem balançar.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="25" y1="96" x2="155" y2="96" stroke="var(--border-hi)" stroke-width="2"/>
        <circle cx="88" cy="24" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
        <line x1="88" y1="31" x2="88" y2="66" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="88" y1="66" x2="80" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="88" y1="66" x2="96" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="88" y1="40" x2="96" y2="58" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
        <g class="anim-curl">
          <line x1="96" y1="58" x2="118" y2="48" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="121" cy="46" r="5" fill="var(--primary)"/>
        </g>
      </svg>
    `
  },
  squat: {
    label: 'Agachamento / Pernas',
    cue: 'Pés firmes, joelhos acompanhando a ponta dos pés, controle na descida.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="20" y1="96" x2="160" y2="96" stroke="var(--border-hi)" stroke-width="2"/>
        <g class="anim-squat">
          <circle cx="90" cy="24" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
          <line x1="90" y1="31" x2="90" y2="60" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="65" y1="34" x2="115" y2="34" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="60" x2="76" y2="78" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="76" y1="78" x2="80" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="60" x2="104" y2="78" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="104" y1="78" x2="100" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        </g>
      </svg>
    `
  },
  hinge: {
    label: 'Stiff / Posterior & Glúteo',
    cue: 'Quadril para trás mantendo coluna alinhada, sinta alongar o posterior.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="20" y1="96" x2="160" y2="96" stroke="var(--border-hi)" stroke-width="2"/>
        <g class="anim-hinge">
          <circle cx="66" cy="36" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
          <line x1="72" y1="41" x2="110" y2="56" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="80" y1="46" x2="78" y2="82" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <circle cx="78" cy="84" r="5" fill="var(--primary)"/>
        </g>
        <line x1="110" y1="56" x2="106" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        <line x1="110" y1="56" x2="118" y2="95" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
      </svg>
    `
  },
  stretch: {
    label: 'Alongamento / Mobilidade',
    cue: 'Respire fundo e lento, avance sem dor aguda e mantenha o controle.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="20" y1="94" x2="160" y2="94" stroke="var(--border-hi)" stroke-width="2"/>
        <g class="anim-stretch">
          <circle cx="90" cy="30" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
          <path d="M90 37 Q98 54 90 70" fill="none" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <path d="M90 42 Q115 24 126 18" fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <path d="M90 42 Q65 24 54 18" fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="70" x2="72" y2="93" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="90" y1="70" x2="108" y2="93" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        </g>
      </svg>
    `
  },
  core: {
    label: 'Core / Estabilidade',
    cue: 'Abdômen contraído, pelve encaixada, respiração contínua.',
    svg: `
      <svg viewBox="0 0 180 110" class="demo-svg" aria-hidden="true">
        <line x1="18" y1="92" x2="162" y2="92" stroke="var(--border-hi)" stroke-width="2"/>
        <g class="anim-stretch">
          <circle cx="48" cy="60" r="7" fill="none" stroke="var(--primary)" stroke-width="2"/>
          <line x1="56" y1="64" x2="138" y2="66" stroke="var(--primary)" stroke-width="3" stroke-linecap="round"/>
          <line x1="62" y1="64" x2="62" y2="91" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
          <line x1="138" y1="66" x2="144" y2="91" stroke="var(--text)" stroke-width="3" stroke-linecap="round"/>
        </g>
      </svg>
    `
  }
};

export const DEMO_KEYS = Object.keys(DEMO_META);

export function getDemoMeta(key, name = '') {
  if (key && DEMO_META[key]) return DEMO_META[key];
  const lower = String(name || '').toLowerCase();
  if (/supino|dumbbell press|cross|peito|crucifixo|fly/.test(lower)) return DEMO_META.push;
  if (/flexão|paralela|dip|mergulho/.test(lower)) return DEMO_META.pushup;
  if (/ombro|desenvolv|elevação lateral|elevação frontal|face/.test(lower)) return DEMO_META.shoulder;
  if (/barra|puxada|pulley frente|pull-up|chin-up/.test(lower)) return DEMO_META.pull;
  if (/remada|serrote|superman/.test(lower)) return DEMO_META.row;
  if (/rosca|bíceps|tríceps|corda|testa/.test(lower)) return DEMO_META.curl;
  if (/agach|leg press|afundo|avanço|búlgaro|step|extensora|panturrilha|salto|pistol/.test(lower)) return DEMO_META.squat;
  if (/stiff|flexora|pélvica|ponte|posterior|glúteo|terra/.test(lower)) return DEMO_META.hinge;
  if (/prancha|abdom|core|hanging|knee|walkout|escalador|mountain/.test(lower)) return DEMO_META.core;
  return DEMO_META.stretch;
}

export function resolveExerciseImages(item) {
  const poolEntry = getDefaultPoolEntryForName(item?.name, item?.fdbId);
  const cachedOverride = poolEntry?.id ? state.workout?.poolMediaOverrides?.[poolEntry.id] : '';
  const href = safeHref(item?.mediaUrl || cachedOverride || '');
  const ytId = extractYouTubeId(href);
  if (href && ytId) return { kind: 'youtube', ytId, href };
  if (href) {
    if (/\/0\.jpg(\?|$)/i.test(href)) {
      return { kind: 'frames', frames: [href, href.replace(/\/0\.jpg/i, '/1.jpg')], href };
    }
    return { kind: 'image', url: href, href };
  }

  const fdbId = item?.fdbId || poolEntry?.fdbId || '';
  if (fdbId) {
    const frames = fdbFrames(fdbId);
    return { kind: 'frames', frames, href: frames[0] };
  }
  return { kind: 'svg', href: '' };
}

/**
 * Thumbnail moderno sempre visível nos cards de exercício e na biblioteca.
 * Exibe as 2 fotos animadas do free-exercise-db (ou GIF salvo pelo usuário) com fallback SVG instantâneo.
 */
export function renderExerciseThumb(item) {
  const meta = getDemoMeta(item?.demoKey, item?.name);
  const resolved = resolveExerciseImages(item);

  if (resolved.kind === 'image') {
    return `
      <div class="ex-thumb-box">
        <img src="${esc(resolved.url)}" alt="" class="ex-thumb-img" loading="lazy" decoding="async" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
        <div class="ex-thumb-fallback" style="display:none">${meta.svg}</div>
      </div>
    `;
  }
  if (resolved.kind === 'frames' && resolved.frames.length >= 2) {
    return `
      <div class="ex-thumb-box demo-flipbook">
        <img src="${esc(resolved.frames[0])}" alt="" class="ex-thumb-img flip-a" loading="lazy" decoding="async" onerror="this.parentElement.classList.add('img-failed')">
        <img src="${esc(resolved.frames[1])}" alt="" class="ex-thumb-img flip-b" loading="lazy" decoding="async" onerror="this.style.display='none'">
        <div class="flip-fallback ex-thumb-fallback">${meta.svg}</div>
      </div>
    `;
  }
  return `
    <div class="ex-thumb-box ex-thumb-svg-only">
      ${meta.svg}
    </div>
  `;
}

/**
 * Só busca GIF online automaticamente quando o exercício NÃO possui fdbId auditado
 * e exige alta correspondência de palavras-chave para nunca mostrar exercício errado.
 */
export async function upgradeExerciseGifInDom(item, containerId) {
  try {
    if (!item?.name) return;
    const poolEntry = getDefaultPoolEntryForName(item.name, item.fdbId);
    // Se já tem fdbId auditado (free-exercise-db), mantém os frames reais sem sobrescrever por busca solta!
    if (item.fdbId || poolEntry?.fdbId) return;

    const current = resolveExerciseImages(item);
    if (current.kind === 'image' || current.kind === 'youtube') return;

    const query = item.nameEn || item.enQuery || item.name;
    const key = String(query).toLowerCase().trim();
    if (!key) return;

    let matchedUrl = gifLookupCache.get(key);
    if (matchedUrl === undefined) {
      const results = await searchExerciseMediaOnline(query);
      const qWords = key.split(/\s+/).filter(w => w.length > 2);
      const best = results.find(r => {
        const title = String(r.title || '').toLowerCase();
        const hits = qWords.filter(w => title.includes(w)).length;
        return qWords.length ? hits >= Math.min(2, qWords.length) : false;
      });
      matchedUrl = best ? best.url : '';
      gifLookupCache.set(key, matchedUrl);
    }

    if (!matchedUrl) return;
    if (item && typeof item === 'object' && !item.mediaUrl) {
      item.mediaUrl = matchedUrl;
    }
    saveState({ notify: false });

    const wrap = document.getElementById(containerId);
    if (!wrap) return;
    const frame = wrap.querySelector('.demo-frame');
    if (frame) {
      if (/\/0\.jpg(\?|$)/i.test(matchedUrl)) {
        frame.classList.add('demo-flipbook');
        frame.innerHTML = `
          <img src="${esc(matchedUrl)}" alt="" class="demo-img flip-a" decoding="async">
          <img src="${esc(matchedUrl.replace(/\/0\.jpg/i, '/1.jpg'))}" alt="" class="demo-img flip-b" decoding="async">
        `;
      } else {
        frame.classList.remove('demo-flipbook');
        frame.innerHTML = `<img src="${esc(matchedUrl)}" alt="Execução — ${esc(item.name)}" class="demo-img" decoding="async">`;
      }
    }
  } catch (err) {}
}

export function buildYouTubeSearchUrl(exerciseName, extra = 'execucao correta') {
  const q = encodeURIComponent(`${exerciseName} ${extra}`.trim());
  return `https://www.youtube.com/results?search_query=${q}`;
}

export function preloadExerciseMedia(item) {
  try {
    const resolved = resolveExerciseImages(item);
    if (resolved.kind === 'image' && resolved.url) {
      const img = new Image();
      img.decoding = 'async';
      img.src = resolved.url;
    } else if (resolved.kind === 'frames' && resolved.frames?.length) {
      resolved.frames.forEach(src => {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      });
    }
  } catch (err) {}
}

export function renderExerciseDemoBlock(item, { compact = false, showRefetch = false, refetchAttrs = '' } = {}) {
  const meta = getDemoMeta(item?.demoKey, item?.name);
  const resolved = resolveExerciseImages(item);

  let visualHtml = '';
  if (resolved.kind === 'youtube' && !compact) {
    visualHtml = `
      <div class="yt-embed-wrap">
        <iframe
          src="https://www.youtube-nocookie.com/embed/${esc(resolved.ytId)}"
          title="Execução: ${esc(item?.name || 'Exercício')}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen
          loading="lazy"
        ></iframe>
      </div>
    `;
  } else if (resolved.kind === 'image') {
    visualHtml = `
      <div class="demo-frame ${compact ? 'compact' : ''}">
        <img src="${esc(resolved.url)}" alt="Execução de ${esc(item?.name || 'exercício')}" class="demo-img" decoding="async" onerror="this.style.display='none';this.nextElementSibling.style.display='block'">
        <div style="display:none;width:100%">${meta.svg}</div>
      </div>
    `;
  } else if (resolved.kind === 'frames' && resolved.frames.length >= 2) {
    visualHtml = `
      <div class="demo-frame demo-flipbook ${compact ? 'compact' : ''}">
        <img src="${esc(resolved.frames[0])}" alt="Posição inicial — ${esc(item?.name || '')}" class="demo-img flip-a" decoding="async" onerror="this.parentElement.classList.add('img-failed')">
        <img src="${esc(resolved.frames[1])}" alt="Posição final — ${esc(item?.name || '')}" class="demo-img flip-b" decoding="async" onerror="this.style.display='none'">
        <div class="flip-fallback">${meta.svg}</div>
      </div>
    `;
  } else {
    visualHtml = `
      <div class="demo-frame ${compact ? 'compact' : ''}">
        ${meta.svg}
      </div>
    `;
  }

  const ytSearch = buildYouTubeSearchUrl(
    item?.name || 'exercicio',
    item?.demoKey === 'stretch' ? 'alongamento como fazer' : 'execucao correta Laercio Refundini'
  );

  return `
    <div class="demo-box">
      ${visualHtml}
      <div class="tiny muted mt-2">${esc(item?.note || meta.cue)}</div>
      <div class="row-wrap mt-2" style="justify-content:center">
        ${showRefetch ? `<button type="button" class="btn btn-xs btn-cyan" ${refetchAttrs}>↻ Rebuscar outra imagem/GIF</button>` : ''}
        <a class="btn btn-xs btn-ghost" href="${esc(ytSearch)}" target="_blank" rel="noopener noreferrer">YouTube ↗</a>
      </div>
    </div>
  `;
}
