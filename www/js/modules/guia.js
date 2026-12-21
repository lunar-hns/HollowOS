import { state, saveState } from '../state.js';
import { esc, toast, dispatchAction } from '../utils.js';
import { openModal, closeModal } from '../ui.js';
import { requestNotificationPermission } from '../services/notifications.js';

const GUIDE_SECTIONS = [
  {
    title: 'Como o HollowOS ajuda quem tem TDAH',
    body: 'O cérebro com TDAH esquece o que não vê. Por isso, a aba Hoje reúne pendências de Saúde, Tracker atrasado, próxima Refeição e próxima micro-ação dos seus Projetos no mesmo lugar — e o botão ▶ Sessão guia você etapa por etapa em tela cheia sem distrações.'
  },
  {
    title: 'Hoje, Rotinas & Agenda Semanal Automática',
    body: 'Defina na Agenda Semanal (Hoje → Semana, Treino ou Estudos) o que varia em cada dia da semana. Insira Sessão Corpo & Mente, Foco & Estudos, Modo Cozinha ou outra sub-rotina dentro da sua rotina da Manhã/Noite para rodar tudo automaticamente!'
  },
  {
    title: 'Dieta, Modo Cozinha, Pool de Receitas & Bioimpedância',
    body: 'Escolha pratos no Pool de Receitas ou use o Gerador de Dieta (offline ou IA) alimentado pela sua Bioimpedância. Na hora de cozinhar, abra o Modo Cozinha para manter receitas e ingredientes na tela enquanto roda vários timers ao mesmo tempo.'
  },
  {
    title: 'Estudos, Cursos & Hobbies',
    body: 'Crie um Curso, cadastre as Matérias e avance aula por aula até dominar cada matéria e completar a trilha (com link direto para sua pasta do Google Drive). Em Hobbies, acompanhe constância semanal, sequência e horas praticadas.'
  },
  {
    title: 'Corpo & Mente (Ordem Pessoal + Calma & Foco)',
    body: 'Personalize a ordem exata da sua sessão Corpo & Mente (respiração animada, meditação passo a passo no app, alongamento e o treino agendado do dia). As sessões têm visual Zen limpo com controle de música Lo-fi direto na barra superior.'
  },
  {
    title: 'Diário, Projetos & Vida',
    body: 'No Diário, clique em qualquer página para ler em tela cheia e acompanhe o Mapa de Humor (30 dias). Em Projetos, organize metas reais com etapas, orçamento e quebra com IA. Em Vida, você encontra Eventos & Presentes (com previsão do tempo!), Saúde, Tracker de manutenção, Estantes com capas reais e Finanças + Freio de Impulso.'
  },
  {
    title: 'Som, Lo-fi Offline, Temas & Instalação',
    body: 'Clique no botão de Música na barra superior para ouvir Lo-fi Rhodes, Chuva ou Ruído Marrom 100% offline, abrir playlists ou enviar seus próprios arquivos MP3. Em Config, personalize cores prontas, temas de som, notificações e backup. Para instalar no celular: menu do Chrome → "Instalar app" ou baixe o APK em GitHub Releases.'
  }
];

export function openGuideModal(render = () => {}, isFirstVisit = false) {
  openModal(
    isFirstVisit ? 'Bem-vindo ao HollowOS — Guia Rápido' : 'Guia Prático do HollowOS',
    `
      <div class="col">
        ${isFirstVisit ? `
          <div class="card col" style="border-color:var(--primary-line)">
            <div class="small bold primary">Comece em 10 segundos (opcional)</div>
            <div class="grid-2">
              <div class="field mb-0">
                <label class="label">Como quer ser chamado(a)?</label>
                <input class="input" id="gd-name" value="${esc(state.profile?.name || '')}" placeholder="Seu nome ou apelido">
              </div>
              <div class="field mb-0">
                <label class="label">Sua cidade (clima e eventos)</label>
                <input class="input" id="gd-city" value="${esc(state.userCity || '')}" placeholder="Ex: Curitiba, PR">
              </div>
            </div>
            <div class="row-wrap">
              <button type="button" class="btn btn-xs btn-cyan" id="gd-notif">Ativar notificações de rotina</button>
            </div>
          </div>
        ` : ''}

        <div class="col" style="gap:8px">
          ${GUIDE_SECTIONS.map((sec, i) => `
            <details class="card" ${i < 2 ? 'open' : ''} style="padding:10px 12px">
              <summary class="small bold" style="cursor:pointer">${esc(sec.title)}</summary>
              <p class="tiny muted mt-2" style="line-height:1.6">${esc(sec.body)}</p>
            </details>
          `).join('')}
        </div>
      </div>
    `,
    `
      <button type="button" class="btn btn-primary" id="gd-done">${isFirstVisit ? 'Começar a usar' : 'Entendi'}</button>
    `
  );

  const notifBtn = document.getElementById('gd-notif');
  if (notifBtn) {
    notifBtn.onclick = async () => {
      await requestNotificationPermission();
    };
  }

  document.getElementById('gd-done').onclick = () => {
    const nm = document.getElementById('gd-name');
    const ct = document.getElementById('gd-city');
    if (nm) state.profile.name = nm.value.trim();
    if (ct && ct.value.trim()) state.userCity = ct.value.trim();
    state.ui.onboardingSeen = true;
    saveState();
    closeModal();
    render();
    if (isFirstVisit) toast('Tudo pronto! Bom uso do HollowOS.', 'emerald');
  };
}

const CLICK_ACTIONS = {
  'open-guide': (_, render) => openGuideModal(render, false)
};

export function handleGuiaClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
