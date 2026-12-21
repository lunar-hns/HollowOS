import { state, saveState } from '../state.js';
import { esc, toast, dispatchAction, compressImageFileToDataUrl } from '../utils.js';
import { icon } from '../icons.js';
import { BUILTIN_THEMES, applyThemePreferences } from '../services/themes.js';
import { applyWallpaper } from '../services/wallpaper.js';
import { requestNotificationPermission, getNotificationPermission } from '../services/notifications.js';
import { detectCurrentCity } from '../services/weather.js';
import { playSfx } from '../services/sound.js';

const MANUAL_CHAPTERS = [
  {
    tag: '01 · VISÃO GERAL & INÍCIO',
    title: 'Feito para mentes que precisam ver para lembrar',
    subtitle: 'O HollowOS reúne o essencial do seu dia na aba Início — sem menus confusos, sem culpa e 100% offline-first.',
    highlights: [
      { label: 'Fora da Rotina vs Encaixado', text: 'Itens do dia aparecem no topo apenas se não estiverem em uma rotina. Clique em "↳" para encaixar Treino, Estudo ou Hobby na Manhã/Noite (Sempre, em dias específicos ou Só Hoje).' },
      { label: 'Tracker 7 Dias & Estatísticas', text: 'Acompanhe sua consistência diária, sequência ativa, média de água, treinos no mês, humor e evolução dos projetos direto na aba Estatísticas.' },
      { label: 'Abas na Sua Ordem', text: 'Segure e arraste qualquer aba na barra superior (ou toque longo no celular) para deixar o HollowOS com a sua prioridade.' }
    ],
    tip: 'Dica TDAH: Em dias difíceis ou cansados, ative o Modo Lite — ele esconde o excesso e mantém apenas o mínimo viável para você não quebrar o ritmo.'
  },
  {
    tag: '02 · NOTÍCIAS 06:00, CLIMA & AGENDA DO DIA',
    title: 'Comece informado sem cair no scroll infinito',
    subtitle: 'Em Início → Notícias você tem previsão detalhada, o que acontece hoje e um briefing automático diário.',
    highlights: [
      { label: 'Auto-Briefing às 06:00 (Hoje & Ontem)', text: 'Todo dia a partir das 6h o app coleta manchetes das suas categorias e mantém salvo o resumo de Hoje e de Ontem para ler quando quiser.' },
      { label: 'Fixar Manchetes', text: 'Gostou de um assunto para conversar ou ler depois? Clique em "📌 Fixar" na manchete para guardá-la permanentemente nos Tópicos Fixados abaixo.' },
      { label: 'Clima Completo & Eventos do Dia', text: 'Veja temperatura, sensação, umidade, UV, previsão Manhã/Tarde/Noite, feriados nacionais, seus eventos marcados e efemérides de Hoje na História.' }
    ],
    tip: 'Dica: Cole sua chave gratuita do Google AI Studio em Configurações → Sync & IA para receber o resumo sintetizado por IA.'
  },
  {
    tag: '03 · DIETA, CARDÁPIO & MODO COZINHA',
    title: 'Da receita à lista de mercado sem esforço',
    subtitle: 'Organize o que comer sem precisar contar marmitas — com cálculo automático de macros e micronutrientes.',
    highlights: [
      { label: 'Cardápio com Macros & Micros', text: 'Na aba Cardápio, crie várias opções de Café, Almoço/Jantar e Lanche usando o Pool de Receitas. Calorias, proteína, carbo, gordura, fibras, ferro e cálcio são calculados automaticamente.' },
      { label: 'Compras por Corredor (3 Dias ou Semana)', text: 'A aba Compras soma automaticamente os ingredientes da sua grade semanal agrupados por corredor do mercado — com botão "📋 Copiar Lista" pronto para o WhatsApp.' },
      { label: 'Modo Cozinha Limpo', text: 'Ao cozinhar, abra o Modo Cozinha para manter UMA receita limpa na tela com ingredientes marcáveis e múltiplos timers rodando ao mesmo tempo.' }
    ],
    tip: 'Dica: Use o ícone de engrenagem na aba Dieta para ajustar suas metas diárias de Kcal, Proteína, Carbo, Gordura e Fibras.'
  },
  {
    tag: '04 · ESTUDOS, TRILHAS & HOBBIES',
    title: 'Constância nos cursos e prazer nos hobbies',
    subtitle: 'Tudo unificado em 3 abas curtas: Hoje, Semana e Acervo.',
    highlights: [
      { label: 'Cursos por Matéria & Domínio', text: 'Crie trilhas (concursos, faculdade, idiomas), adicione matérias com número de aulas e avance aula por aula até dominar cada matéria — com link direto para sua pasta do Drive.' },
      { label: 'Hobbies Fixos ou Flexíveis', text: 'Escolha se um hobby tem dias fixos (ex: Violão Seg/Qua) ou se é flexível (ex: Desenhar 1× na semana sem pressão). Acompanhe minutos acumulados e nível.' },
      { label: 'Sessão de Foco & Estudos', text: 'Rode ciclos de Sprint TDAH (15/5), Pomodoro (25/5), Deep Work (45/10) ou Livre já abrindo os links da matéria de hoje.' }
    ],
    tip: 'Dica: Você pode encaixar "Estudo" dentro da sua Rotina da Tarde ou Noite para nunca esquecer de abrir o curso.'
  },
  {
    tag: '05 · TREINO, CORPO & MENTE + MINDFULNESS',
    title: 'Seu corpo e sua calma na ordem certa',
    subtitle: 'Inspirado no Nike Training Club e no Calm — totalmente adaptável ao seu espaço e energia.',
    highlights: [
      { label: 'Academia, Casa & Praça', text: 'Treinos separados por ambiente (incluindo divisão ABC 3×1 do Laércio na Academia, peso corporal em Casa e calistenia na Praça) com GIFs animados multi-frame.' },
      { label: 'Mindfulness Offline', text: 'Respiração guiada animada com som ambiente suave para inspirar/segurar/expirar + meditações passo a passo na tela, 100% offline.' },
      { label: 'Sua Ordem Pessoal', text: 'Clique na engrenagem da aba Treino para montar a sequência exata da sua sessão (ex: Respiração → Alongamento → Treino) e agendar cada dia da semana.' }
    ],
    tip: 'Dica: Se um exercício estiver sem imagem boa, clique em "GIF" → "Trocar imagem" para buscar outro GIF gratuito instantaneamente.'
  },
  {
    tag: '06 · CADERNOS COLORIDOS & PROJETOS',
    title: 'Tire tudo da cabeça e transforme em passos reais',
    subtitle: 'Cadernos visuais com constância colorida + gestão de projetos inspirada no Notion e Todoist.',
    highlights: [
      { label: 'Cadernos com Tracker Colorido', text: 'Crie quantos cadernos quiser (Diário, Trabalho, Terapia, Livros), escolha a cor de cada um e veja um tracker de 30 dias colorido + Mapa de Humor embaixo.' },
      { label: 'OCR de Foto de Caderno', text: 'Escreveu no papel? Tire foto e transcreva automaticamente para dentro do seu caderno digital com IA.' },
      { label: 'Projetos com Marcos & Quick Dump', text: 'Use o botão "+ Dump" no topo a qualquer segundo para capturar ideias no Inbox, e quebre projetos grandes (CNH, Saúde, Casa) em etapas e orçamento.' }
    ],
    tip: 'Dica: Em Cadernos → engrenagem, você personaliza a cor de cada caderno e pode copiar todas as suas notas em Markdown.'
  },
  {
    tag: '07 · VIDA: AUTOCONHECIMENTO, MANUTENÇÃO & MAIS',
    title: 'Tudo o que sustenta uma vida bem cuidada',
    subtitle: 'Um espaço completo para sua identidade, saúde, casa, lazer e dinheiro.',
    highlights: [
      { label: 'Quadro de Autoconhecimento', text: 'Personalize blocos de Valores, Manual de Energia (o que recarrega vs drena), Gatilhos TDAH, Limites e responda a Pergunta de Reflexão do Dia.' },
      { label: 'Saúde, Bioimpedância & Manutenção', text: 'Acompanhe remédios/suplementos + evolução corporal (peso, gordura, massa muscular) em Saúde, e cuidados periódicos (casa, pets, beleza) em Manutenção.' },
      { label: 'Eventos com Clima, Estantes & Finanças', text: 'Planeje encontros e presentes com previsão do tempo na data, conecte estantes (AniList/MAL/CSV) com capas reais e controle assinaturas + Freio de Impulso.' }
    ],
    tip: 'Dica: Em Vida → Eventos, clique em qualquer evento com data marcada para ver se vai chover e ativar seu Plano B.'
  },
  {
    tag: '08 · SESSÕES ZEN, LO-FI & PRIVACIDADE',
    title: 'Modo foco sem distrações e seus dados só seus',
    subtitle: 'Execute rotinas inteiras no piloto automático com fundo personalizável e trilha sonora.',
    highlights: [
      { label: 'Troca Fluida no Meio da Rotina', text: 'Se você colocou Treino ou Estudos no meio da Rotina da Manhã, a sessão executa o bloco completo mostrando qual etapa vem depois e devolve você ao resto da rotina!' },
      { label: 'Fundo Personalizável & Lo-fi Offline', text: 'Escolha fundo Aurora, Tema Limpo, Relevo ou envie sua foto do aparelho. Controle rádio Lo-fi/Chuva/Ruído Marrom ou seus próprios MP3 direto na barra da sessão.' },
      { label: 'Privacidade Total & Backup', text: 'Zero servidores terceiros: seus dados ficam no seu aparelho. Ative Google Drive opcional ou baixe backup .json em 1 clique em Configurações → Sync & IA.' }
    ],
    tip: 'Atalho: No computador, use as setas ← e → para navegar neste manual e Esc para fechar qualquer janela.'
  }
];

const guideState = {
  open: false,
  mode: 'manual', // 'onboarding' | 'manual'
  step: 0,
  renderApp: () => {}
};

export function isGuideOpen() {
  return guideState.open;
}

export function closeGuideOverlay(render = guideState.renderApp) {
  guideState.open = false;
  const el = document.getElementById('guide-overlay');
  if (el) {
    el.classList.add('hidden');
    el.innerHTML = '';
  }
  if (!state.ui.onboardingSeen) {
    state.ui.onboardingSeen = true;
    saveState({ notify: false });
  }
  if (typeof render === 'function') render();
}

function renderOnboardingBody() {
  const step = guideState.step;
  const p = state.profile || {};
  const initials = (p.name || 'HO').slice(0, 2).toUpperCase();
  const curTheme = state.ui.themeId || 'hollowns-aqua';
  const curWp = state.ui.wallpaper?.mode || 'topo';
  const curSessBg = state.ui.sessionBg?.mode || 'aurora';
  const morningRt = state.routines.find(r => r.id === 'rt_manha') || state.routines[0];
  const nightRt = state.routines.find(r => r.id === 'rt_noite') || state.routines[state.routines.length - 1];
  const workoutInMorning = (state.routineRouting?.rules || []).some(r => r.itemKey === 'workout' && r.routineId === morningRt?.id);
  const studyInNight = (state.routineRouting?.rules || []).some(r => r.itemKey === 'study' && r.routineId === nightRt?.id);
  const notifPerm = getNotificationPermission();

  if (step === 0) {
    return `
      <div class="guide-hero-tag">PASSO 1 DE 4 · IDENTIDADE</div>
      <h1 class="guide-h1">Bem-vindo ao seu HollowOS</h1>
      <p class="guide-lead">Vamos deixar tudo com a sua cara em menos de 1 minuto. Tudo fica salvo apenas no seu aparelho — você pode mudar qualquer coisa depois.</p>

      <div class="card col mt-3" style="gap:14px;text-align:left">
        <div class="row" style="gap:14px">
          ${p.avatarUrl
            ? `<img src="${esc(p.avatarUrl)}" alt="Foto de perfil" class="user-avatar-lg">`
            : `<span class="user-avatar-lg user-avatar-initials">${esc(initials)}</span>`
          }
          <div class="col flex-1" style="gap:6px">
            <div class="small bold">Sua foto de perfil (opcional)</div>
            <div class="row-wrap">
              <label class="btn btn-xs btn-cyan" style="cursor:pointer">
                📷 Escolher do aparelho
                <input type="file" accept="image/*" class="hidden" data-action="ob-avatar-upload">
              </label>
              ${p.avatarUrl ? `<button type="button" class="btn btn-xs btn-ghost" data-action="ob-avatar-clear">Remover</button>` : ''}
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="field mb-0">
            <label class="label">Como quer ser chamado(a)?</label>
            <input class="input" id="ob-name" value="${esc(p.name || '')}" placeholder="Ex: Luan, Alex, Sam...">
          </div>
          <div class="field mb-0">
            <label class="label">Sua Cidade (Clima & Notícias 6h)</label>
            <div class="row" style="gap:6px">
              <input class="input flex-1" id="ob-city" value="${esc(state.userCity || '')}" placeholder="Ex: Curitiba, PR">
              <button type="button" class="btn btn-xs btn-ghost" data-action="ob-gps" title="Detectar por GPS">${icon('mapPin', 13)}</button>
            </div>
          </div>
        </div>

        <div class="field mb-0">
          <label class="label">Qual seu foco principal nesta fase? (opcional)</label>
          <input class="input" id="ob-focus" value="${esc(p.focus || '')}" placeholder="Ex: Constância nos treinos, passar no concurso, organizar a rotina...">
        </div>
      </div>
    `;
  }

  if (step === 1) {
    return `
      <div class="guide-hero-tag">PASSO 2 DE 4 · VISUAL & AMBIENTE</div>
      <h1 class="guide-h1">Escolha a atmosfera do seu espaço</h1>
      <p class="guide-lead">Clique em qualquer paleta abaixo para ver o aplicativo mudar ao vivo agora mesmo.</p>

      <div class="card col mt-3" style="gap:12px;text-align:left">
        <div class="label mb-0">Paleta de Cores</div>
        <div class="grid-3">
          ${BUILTIN_THEMES.slice(0, 6).map(thm => `
            <button
              type="button"
              class="card row"
              style="padding:10px;cursor:pointer;text-align:left;gap:8px;border-color:${curTheme === thm.id ? 'var(--primary)' : 'var(--border)'};background:${curTheme === thm.id ? 'var(--primary-soft)' : 'var(--card)'}"
              data-action="ob-theme"
              data-tid="${esc(thm.id)}"
            >
              <span style="width:20px;height:20px;border-radius:3px;border:1px solid ${esc(thm.border)};background:linear-gradient(135deg,${esc(thm.bg)} 50%,${esc(thm.primary)} 50%);flex-shrink:0"></span>
              <div style="min-width:0">
                <div class="tiny bold">${esc(thm.name)}</div>
                <div class="tiny dim" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(thm.tagline || '')}</div>
              </div>
            </button>
          `).join('')}
        </div>

        <div class="grid-2 mt-1">
          <div class="col" style="gap:6px">
            <span class="label mb-0">Fundo Principal</span>
            <div class="row-wrap">
              ${[['topo', 'Topográfico'], ['gradient', 'Gradiente'], ['solid', 'Limpo']].map(([id, lbl]) => `
                <button type="button" class="btn btn-xs ${curWp === id ? 'btn-primary' : 'btn-ghost'}" data-action="ob-wp" data-mode="${id}">${lbl}</button>
              `).join('')}
            </div>
          </div>

          <div class="col" style="gap:6px">
            <span class="label mb-0">Fundo da Tela de Sessão</span>
            <div class="row-wrap">
              ${[['aurora', 'Aurora'], ['theme', 'Limpo'], ['topo', 'Relevo']].map(([id, lbl]) => `
                <button type="button" class="btn btn-xs ${curSessBg === id ? 'btn-primary' : 'btn-ghost'}" data-action="ob-swp" data-mode="${id}">${lbl}</button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="between" style="padding-top:8px;border-top:1px solid var(--border-soft)">
          <span class="small muted">Efeitos sonoros táteis ao marcar tarefas</span>
          <button type="button" class="btn btn-xs ${state.audio?.sfxEnabled !== false ? 'btn-cyan' : 'btn-ghost'}" data-action="ob-sfx">${state.audio?.sfxEnabled !== false ? 'Som ON' : 'Mudo'}</button>
        </div>
      </div>
    `;
  }

  if (step === 2) {
    return `
      <div class="guide-hero-tag">PASSO 3 DE 4 · SEU RITMO ANTI-TDAH</div>
      <h1 class="guide-h1">Ajuste como o seu dia funciona</h1>
      <p class="guide-lead">Defina seus horários base e escolha se quer encaixar Treino e Estudos direto dentro das suas rotinas.</p>

      <div class="card col mt-3" style="gap:12px;text-align:left">
        <div class="grid-2">
          ${morningRt ? `
            <div class="field mb-0">
              <label class="label">Horário — ${esc(morningRt.name)}</label>
              <input type="time" class="input" id="ob-rt-morning" value="${esc(morningRt.reminderTime || '07:30')}">
            </div>
          ` : ''}
          ${nightRt ? `
            <div class="field mb-0">
              <label class="label">Horário — ${esc(nightRt.name)}</label>
              <input type="time" class="input" id="ob-rt-night" value="${esc(nightRt.reminderTime || '21:30')}">
            </div>
          ` : ''}
        </div>

        <div class="col" style="gap:8px">
          <div class="between" style="padding:8px 10px;border:1px solid var(--border-soft);border-radius:var(--radius)">
            <div>
              <div class="small bold">Modo Lite (Apenas essenciais)</div>
              <div class="tiny dim">Ideal se você prefere começar bem leve e sem sobrecarga visual.</div>
            </div>
            <button type="button" class="btn btn-xs ${state.ui.lowBattery ? 'btn-amber' : 'btn-ghost'}" data-action="ob-lite">${state.ui.lowBattery ? 'Ativo' : 'OFF'}</button>
          </div>

          ${morningRt ? `
            <div class="between" style="padding:8px 10px;border:1px solid var(--border-soft);border-radius:var(--radius)">
              <div>
                <div class="small bold">Encaixar Treino na rotina "${esc(morningRt.name)}"</div>
                <div class="tiny dim">Sai dos avisos do topo e entra direto na sua rotina da manhã.</div>
              </div>
              <button type="button" class="btn btn-xs ${workoutInMorning ? 'btn-primary' : 'btn-ghost'}" data-action="ob-route-workout">${workoutInMorning ? '✓ Encaixado' : 'Encaixar'}</button>
            </div>
          ` : ''}

          ${nightRt ? `
            <div class="between" style="padding:8px 10px;border:1px solid var(--border-soft);border-radius:var(--radius)">
              <div>
                <div class="small bold">Encaixar Estudos na rotina "${esc(nightRt.name)}"</div>
                <div class="tiny dim">Seu curso do dia aparece pronto dentro da rotina da noite.</div>
              </div>
              <button type="button" class="btn btn-xs ${studyInNight ? 'btn-primary' : 'btn-ghost'}" data-action="ob-route-study">${studyInNight ? '✓ Encaixado' : 'Encaixar'}</button>
            </div>
          ` : ''}

          <div class="between" style="padding:8px 10px;border:1px solid var(--border-soft);border-radius:var(--radius)">
            <div>
              <div class="small bold">Lembretes no navegador / celular</div>
              <div class="tiny dim">Status atual: <span class="mono">${esc(notifPerm)}</span></div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="ob-notif">${notifPerm === 'granted' ? '✓ Ativado' : 'Ativar alertas'}</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="guide-hero-tag">PASSO 4 DE 4 · TUDO PRONTO</div>
    <h1 class="guide-h1">${p.name ? `Tudo pronto, ${esc(p.name)}!` : 'Seu HollowOS está pronto!'}</h1>
    <p class="guide-lead">Seu sistema pessoal foi configurado com sucesso. Você pode abrir o Manual Passo-a-Passo agora ou ir direto para o seu dia.</p>

    <div class="grid-3 mt-3" style="text-align:left">
      <div class="card col" style="gap:4px">
        <span class="tiny mono primary">PERFIL & CLIMA</span>
        <strong class="small">${esc(p.name || 'Anônimo')}</strong>
        <span class="tiny dim">${esc(state.userCity || 'Cidade não definida')}</span>
      </div>
      <div class="card col" style="gap:4px">
        <span class="tiny mono primary">AMBIENTE</span>
        <strong class="small">${esc(BUILTIN_THEMES.find(t => t.id === curTheme)?.name || 'Personalizado')}</strong>
        <span class="tiny dim">Sessão: ${esc(curSessBg)} · Som: ${state.audio?.sfxEnabled !== false ? 'ON' : 'OFF'}</span>
      </div>
      <div class="card col" style="gap:4px">
        <span class="tiny mono primary">PRIVACIDADE</span>
        <strong class="small">100% Local & Offline</strong>
        <span class="tiny dim">Backup .json ou Drive em Config</span>
      </div>
    </div>

    <div class="row-wrap mt-4" style="justify-content:center;gap:10px">
      <button type="button" class="btn btn-lg btn-primary" data-action="guide-finish">Entrar no HollowOS →</button>
      <button type="button" class="btn btn-lg btn-ghost" data-action="guide-switch-mode" data-mode="manual">📖 Ler Manual Passo-a-Passo</button>
    </div>
  `;
}

function renderManualBody() {
  const ch = MANUAL_CHAPTERS[guideState.step] || MANUAL_CHAPTERS[0];
  return `
    <div class="guide-chapter-pills mb-3">
      ${MANUAL_CHAPTERS.map((c, idx) => `
        <button
          type="button"
          class="btn btn-xs ${idx === guideState.step ? 'btn-primary' : 'btn-ghost'}"
          data-action="guide-jump"
          data-step="${idx}"
        >${String(idx + 1).padStart(2, '0')}</button>
      `).join('')}
    </div>

    <div class="guide-hero-tag">${esc(ch.tag)}</div>
    <h1 class="guide-h1">${esc(ch.title)}</h1>
    <p class="guide-lead">${esc(ch.subtitle)}</p>

    <div class="grid-3 mt-4" style="text-align:left">
      ${ch.highlights.map(h => `
        <div class="card col" style="gap:6px;padding:14px">
          <div class="small bold primary">${esc(h.label)}</div>
          <p class="tiny muted" style="line-height:1.6">${esc(h.text)}</p>
        </div>
      `).join('')}
    </div>

    <div class="card mt-3" style="text-align:left;border-color:var(--primary-line);background:var(--primary-soft);padding:12px 14px">
      <span class="small">${esc(ch.tip)}</span>
    </div>
  `;
}

function persistOnboardingInputs() {
  if (guideState.mode !== 'onboarding') return;
  const nm = document.getElementById('ob-name');
  const ct = document.getElementById('ob-city');
  const fc = document.getElementById('ob-focus');
  if (nm) { state.profile = state.profile || {}; state.profile.name = nm.value.trim(); }
  if (ct) state.userCity = ct.value.trim();
  if (fc) { state.profile = state.profile || {}; state.profile.focus = fc.value.trim(); }

  const mr = document.getElementById('ob-rt-morning');
  const nr = document.getElementById('ob-rt-night');
  if (mr) {
    const rt = state.routines.find(r => r.id === 'rt_manha') || state.routines[0];
    if (rt) rt.reminderTime = mr.value;
  }
  if (nr) {
    const rt = state.routines.find(r => r.id === 'rt_noite') || state.routines[state.routines.length - 1];
    if (rt) rt.reminderTime = nr.value;
  }
  saveState({ notify: false });
}

function renderGuideOverlay() {
  const el = document.getElementById('guide-overlay');
  if (!el || !guideState.open) return;

  const isOnboard = guideState.mode === 'onboarding';
  const totalSteps = isOnboard ? 4 : MANUAL_CHAPTERS.length;
  const isLast = guideState.step >= totalSteps - 1;
  const pct = Math.round(((guideState.step + 1) / totalSteps) * 100);

  el.classList.remove('hidden');
  el.innerHTML = `
    <div class="zen-progress-rail"><i style="width:${pct}%"></i></div>

    <div class="guide-topbar">
      <div class="row" style="gap:8px">
        <span class="mono tiny primary bold">HOLLOWOS v6.0</span>
        <div class="sub-tabs" style="margin:0;padding:2px">
          <button type="button" class="sub-tab ${isOnboard ? 'active' : ''}" style="padding:4px 9px" data-action="guide-switch-mode" data-mode="onboarding">Setup Inicial</button>
          <button type="button" class="sub-tab ${!isOnboard ? 'active' : ''}" style="padding:4px 9px" data-action="guide-switch-mode" data-mode="manual">Manual Completo</button>
        </div>
      </div>

      <button type="button" class="btn btn-xs btn-ghost" data-action="guide-close" aria-label="Fechar guia">
        ${isOnboard ? 'Pular ✕' : 'Fechar ✕'}
      </button>
    </div>

    <div class="guide-stage view-enter">
      ${isOnboard ? renderOnboardingBody() : renderManualBody()}
    </div>

    <div class="guide-footer">
      <button type="button" class="btn btn-sm btn-ghost" data-action="guide-prev" ${guideState.step === 0 ? 'disabled' : ''}>← Anterior</button>

      <div class="guide-dots" aria-hidden="true">
        ${Array.from({ length: totalSteps }, (_, i) => `
          <span class="guide-dot ${i === guideState.step ? 'active' : (i < guideState.step ? 'done' : '')}"></span>
        `).join('')}
      </div>

      ${isLast
        ? `<button type="button" class="btn btn-sm btn-primary" data-action="guide-finish">${isOnboard ? 'Começar →' : 'Concluir ✓'}</button>`
        : `<button type="button" class="btn btn-sm btn-primary" data-action="guide-next">Próximo →</button>`
      }
    </div>
  `;
}

export function openGuideModal(render = () => {}, isFirstVisit = false) {
  guideState.renderApp = render;
  guideState.open = true;
  guideState.mode = isFirstVisit ? 'onboarding' : 'manual';
  guideState.step = 0;
  playSfx('click');
  renderGuideOverlay();
}

const CLICK_ACTIONS = {
  'open-guide': (_, render) => openGuideModal(render, false),
  'guide-close': (_, render) => {
    persistOnboardingInputs();
    closeGuideOverlay(render);
  },
  'guide-finish': (_, render) => {
    persistOnboardingInputs();
    state.ui.onboardingSeen = true;
    saveState();
    playSfx('complete');
    closeGuideOverlay(render);
    toast('HollowOS configurado e pronto para o seu dia!', 'emerald');
  },
  'guide-switch-mode': (el) => {
    persistOnboardingInputs();
    guideState.mode = el.dataset.mode === 'onboarding' ? 'onboarding' : 'manual';
    guideState.step = 0;
    playSfx('click');
    renderGuideOverlay();
  },
  'guide-jump': (el) => {
    persistOnboardingInputs();
    const max = guideState.mode === 'onboarding' ? 3 : MANUAL_CHAPTERS.length - 1;
    guideState.step = Math.max(0, Math.min(max, Number(el.dataset.step) || 0));
    playSfx('click');
    renderGuideOverlay();
  },
  'guide-prev': () => {
    persistOnboardingInputs();
    if (guideState.step > 0) {
      guideState.step--;
      playSfx('click');
      renderGuideOverlay();
    }
  },
  'guide-next': () => {
    persistOnboardingInputs();
    const max = guideState.mode === 'onboarding' ? 3 : MANUAL_CHAPTERS.length - 1;
    if (guideState.step < max) {
      guideState.step++;
      playSfx('click');
      renderGuideOverlay();
    }
  },
  'ob-avatar-clear': () => {
    persistOnboardingInputs();
    state.profile.avatarUrl = '';
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-gps': async () => {
    persistOnboardingInputs();
    toast('Detectando cidade...', '');
    try {
      const det = await detectCurrentCity();
      state.userCity = det.displayName;
      saveState({ notify: false });
      renderGuideOverlay();
      toast(`Cidade: ${det.displayName}`, 'emerald');
    } catch (err) {
      toast(err.message || 'Falha ao detectar cidade.', 'amber');
    }
  },
  'ob-theme': (el) => {
    state.ui.themeId = el.dataset.tid;
    applyThemePreferences();
    playSfx('click');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-wp': (el) => {
    state.ui.wallpaper = state.ui.wallpaper || {};
    state.ui.wallpaper.mode = el.dataset.mode;
    applyWallpaper();
    playSfx('click');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-swp': (el) => {
    state.ui.sessionBg = state.ui.sessionBg || { mode: 'aurora', imageUrl: '', dim: 0.72 };
    state.ui.sessionBg.mode = el.dataset.mode;
    playSfx('click');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-sfx': () => {
    state.audio = state.audio || {};
    state.audio.sfxEnabled = state.audio.sfxEnabled === false;
    if (state.audio.sfxEnabled) playSfx('check');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-lite': () => {
    persistOnboardingInputs();
    state.ui.lowBattery = !state.ui.lowBattery;
    playSfx('click');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-route-workout': () => {
    persistOnboardingInputs();
    const rt = state.routines.find(r => r.id === 'rt_manha') || state.routines[0];
    if (!rt) return;
    if (!state.routineRouting) state.routineRouting = { rules: [], todayOverrides: { date: '', map: {} } };
    const exists = state.routineRouting.rules.some(r => r.itemKey === 'workout' && r.routineId === rt.id);
    state.routineRouting.rules = state.routineRouting.rules.filter(r => r.itemKey !== 'workout');
    if (!exists) state.routineRouting.rules.push({ id: 'rr_ob_w', itemKey: 'workout', routineId: rt.id, mode: 'always', days: [] });
    playSfx('pop');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-route-study': () => {
    persistOnboardingInputs();
    const rt = state.routines.find(r => r.id === 'rt_noite') || state.routines[state.routines.length - 1];
    if (!rt) return;
    if (!state.routineRouting) state.routineRouting = { rules: [], todayOverrides: { date: '', map: {} } };
    const exists = state.routineRouting.rules.some(r => r.itemKey === 'study' && r.routineId === rt.id);
    state.routineRouting.rules = state.routineRouting.rules.filter(r => r.itemKey !== 'study');
    if (!exists) state.routineRouting.rules.push({ id: 'rr_ob_s', itemKey: 'study', routineId: rt.id, mode: 'always', days: [] });
    playSfx('pop');
    saveState({ notify: false });
    renderGuideOverlay();
  },
  'ob-notif': async () => {
    persistOnboardingInputs();
    await requestNotificationPermission();
    renderGuideOverlay();
  }
};

export function handleGuiaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}

export function handleGuiaChange(act, el) {
  if (act === 'ob-avatar-upload' && el.files?.[0]) {
    persistOnboardingInputs();
    compressImageFileToDataUrl(el.files[0], 240, 0.85).then((dataUrl) => {
      state.profile = state.profile || {};
      state.profile.avatarUrl = dataUrl;
      saveState({ notify: false });
      playSfx('pop');
      renderGuideOverlay();
    }).catch(() => toast('Não foi possível ler a imagem.', 'rose'));
    return true;
  }
  return false;
}
