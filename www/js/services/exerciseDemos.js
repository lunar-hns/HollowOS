import { esc, safeHref, extractYouTubeId } from '../utils.js';

/**
 * Biblioteca de demonstrações visuais animadas (100% offline-first em SVG)
 * + suporte a GIF/imagem customizada ou vídeo do YouTube por exercício/alongamento.
 */
const DEMO_META = {
  push: {
    label: 'Empurrar (Peito / Tríceps)',
    cue: 'Escápulas encaixadas, descida controlada (2–3s), empurre firme sem travar cotovelos.',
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
    cue: 'Corpo alinhado em prancha, cotovelos a ~45° do tronco, peito próximo ao solo/apoio.',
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
    cue: 'Tronco estável sem roubar com a lombar, suba até a linha dos ombros e controle a descida.',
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
    cue: 'Inicie deprimindo as escápulas, puxe com os cotovelos para baixo/trás e segure 1s.',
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
    cue: 'Coluna neutra, puxe em direção ao umbigo fechando as escápulas sem encolher os ombros.',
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
    cue: 'Cotovelos fixos ao lado do tronco, amplitude completa sem balançar o corpo.',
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
    cue: 'Pés firmes, joelhos acompanhando a ponta dos pés, desça controlando e suba empurrando o chão.',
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
    cue: 'Quadril para trás mantendo a coluna reta, joelhos semiflexionados, sinta alongar o posterior.',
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
    cue: 'Respire fundo e lento, avance no alongamento sem dor aguda e mantenha o controle.',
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
    cue: 'Abdômen contraído, pelve encaixada, respiração contínua sem prender o ar.',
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
  if (/supino|cross|peito|crucifixo|fly/.test(lower)) return DEMO_META.push;
  if (/flexão|paralela|dip|mergulho/.test(lower)) return DEMO_META.pushup;
  if (/ombro|desenvolv|elevação lateral|face/.test(lower)) return DEMO_META.shoulder;
  if (/barra|puxada|pulley|pull-up|chin-up/.test(lower)) return DEMO_META.pull;
  if (/remada|serrote|superman/.test(lower)) return DEMO_META.row;
  if (/rosca|bíceps|tríceps|corda|testa/.test(lower)) return DEMO_META.curl;
  if (/agach|leg press|afundo|búlgaro|step|extensora|panturrilha|salto/.test(lower)) return DEMO_META.squat;
  if (/stiff|flexora|pélvica|posterior|glúteo|terra/.test(lower)) return DEMO_META.hinge;
  if (/prancha|abdom|core|hanging|knee/.test(lower)) return DEMO_META.core;
  return DEMO_META.stretch;
}

export function buildYouTubeSearchUrl(exerciseName, extra = 'execucao correta') {
  const q = encodeURIComponent(`${exerciseName} ${extra}`.trim());
  return `https://www.youtube.com/results?search_query=${q}`;
}

export function renderExerciseDemoBlock(item, compact = false) {
  const meta = getDemoMeta(item?.demoKey, item?.name);
  const href = safeHref(item?.mediaUrl || '');
  const ytId = extractYouTubeId(href);
  const isImage = href && !ytId && (/\.(gif|png|jpe?g|webp|svg)(\?|$)/i.test(href) || href.includes('giphy') || href.includes('tenor'));

  let visualHtml = '';
  if (isImage) {
    visualHtml = `
      <div class="demo-frame ${compact ? 'compact' : ''}">
        <img src="${esc(href)}" alt="Execução de ${esc(item?.name || 'exercício')}" class="demo-img" loading="lazy">
      </div>
    `;
  } else if (ytId && !compact) {
    visualHtml = `
      <div class="yt-embed-wrap">
        <iframe
          src="https://www.youtube-nocookie.com/embed/${esc(ytId)}"
          title="Execução: ${esc(item?.name || 'Exercício')}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowfullscreen
          loading="lazy"
        ></iframe>
      </div>
    `;
  } else {
    visualHtml = `
      <div class="demo-frame ${compact ? 'compact' : ''}">
        ${meta.svg}
      </div>
    `;
  }

  const ytSearch = buildYouTubeSearchUrl(item?.name || 'exercicio', item?.demoKey === 'stretch' ? 'alongamento como fazer' : 'execucao correta Laercio Refundini');

  return `
    <div class="demo-box">
      ${visualHtml}
      <div class="tiny muted mt-2">${esc(item?.note || meta.cue)}</div>
      <div class="row-wrap mt-2" style="justify-content:center">
        ${href ? `<a class="btn btn-xs btn-cyan" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir mídia salva ↗</a>` : ''}
        <a class="btn btn-xs btn-ghost" href="${esc(ytSearch)}" target="_blank" rel="noopener noreferrer">Ver execução no YouTube ↗</a>
      </div>
    </div>
  `;
}
