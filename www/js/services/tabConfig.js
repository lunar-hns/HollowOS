import { state, saveState } from '../state.js';
import { esc, toast, safeCopy, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal } from '../ui.js';
import { playSfx } from './sound.js';
import { openWorkoutWizardModal } from '../modules/treino.js';
import { openStudySessionModal } from '../modules/estudos.js';
import { openDriveModal } from './drive.js';

export function tabGearButton(tabId) {
  return `<button type="button" class="btn btn-ghost btn-icon tab-gear-btn" data-action="open-tab-config" data-tab="${esc(tabId)}" aria-label="Configurações desta aba" title="Configurações desta aba">${icon('settings', 15)}</button>`;
}

export function openTabConfigModal(tabId, render = () => {}) {
  playSfx('click');

  if (tabId === '01') {
    openModal(
      'Configurações — Início & Rotinas',
      `
        <div class="col">
          <div class="card between">
            <div>
              <div class="small bold">Modo Lite (Dias cansados)</div>
              <div class="tiny muted">Mostra apenas tarefas essenciais nas rotinas e sessões.</div>
            </div>
            <button type="button" class="btn btn-xs ${state.ui.lowBattery ? 'btn-amber' : 'btn-ghost'}" data-action="tcfg-toggle-lite">${state.ui.lowBattery ? 'Ativo' : 'OFF'}</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Auto-timer nas sessões</div>
              <div class="tiny muted">Inicia o cronômetro automaticamente ao abrir cada etapa.</div>
            </div>
            <button type="button" class="btn btn-xs ${state.ui.autoTimer ? 'btn-cyan' : 'btn-ghost'}" data-action="tcfg-toggle-autotimer">${state.ui.autoTimer ? 'ON' : 'OFF'}</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Horários & Alertas das Rotinas</div>
              <div class="tiny muted">Configure notificações de rotina, água e medicação.</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-action="tcfg-open-global" data-gtab="notificacoes">Alertas →</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Nova Rotina</div>
              <div class="tiny muted">Crie blocos como Manhã, Trabalho, Pós-Treino ou Noite.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="routine-add">+ Rotina</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '02') {
    openModal(
      'Configurações — Dieta & Cozinha',
      `
        <div class="col">
          <div class="card col">
            <div class="small bold">Preenchimento Rápido da Grade Semanal</div>
            <div class="tiny muted">Distribui suas opções cadastradas automaticamente na semana.</div>
            <div class="row-wrap">
              <button type="button" class="btn btn-xs btn-cyan" data-action="diet-autofill" data-mode="weekdays">Seg–Sex</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="week">Semana Toda</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="random">↻ Variar</button>
            </div>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Gerador de Dieta (IA / Offline)</div>
              <div class="tiny muted">Monta cardápio baseado na sua bioimpedância e objetivo.</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-action="diet-open-generator">Abrir</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Nova Medição de Bioimpedância</div>
              <div class="tiny muted">Atualize peso, % gordura, massa muscular e TMB.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="bio-add">+ Medição</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Resetar checks de compras e preparo</div>
              <div class="tiny muted">Limpa os itens marcados para começar uma nova semana.</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="shop-reset-checks">Limpar</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '03') {
    openModal(
      'Configurações — Estudos & Hobbies',
      `
        <div class="col">
          <div class="card between">
            <div>
              <div class="small bold">Sessão de Foco & Estudos</div>
              <div class="tiny muted">Configure Pomodoro, Sprint TDAH, Deep Work ou Livre.</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-action="tcfg-study-session">Configurar</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Agenda Semanal de Estudos</div>
              <div class="tiny muted">Defina qual curso estudar em cada dia da semana.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="tcfg-goto-sub" data-mod="studies" data-sub="agenda">Abrir Agenda</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Novo Curso / Trilha ou Hobby</div>
              <div class="tiny muted">Adicione trilhas com matérias ou habilidades com dias fixos.</div>
            </div>
            <div class="row" style="gap:4px">
              <button type="button" class="btn btn-xs btn-ghost" data-action="course-add">+ Curso</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="hobby-add">+ Hobby</button>
            </div>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '04') {
    const loc = state.ui.activeWorkoutLoc || 'academia';
    openModal(
      'Configurações — Treino & Corpo e Mente',
      `
        <div class="col">
          <div class="card between" style="border-color:var(--primary-line);background:var(--primary-soft)">
            <div>
              <div class="small bold primary">Ordem Pessoal da Sessão Corpo & Mente</div>
              <div class="tiny muted">Reordene (↑ ↓) respiração, meditação, alongamento e treino.</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-action="tcfg-workout-order">Personalizar →</button>
          </div>
          <div class="card col">
            <div class="small bold">Local padrão exibido na aba</div>
            <div class="row-wrap">
              ${[['academia', 'Academia'], ['casa', 'Casa'], ['praca', 'Praça']].map(([k, lbl]) => `
                <button type="button" class="btn btn-xs ${loc === k ? 'btn-primary' : 'btn-ghost'}" data-action="tcfg-workout-loc" data-loc="${k}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Agenda Semanal de Treinos</div>
              <div class="tiny muted">Escolha os dias de treino e os dias de descanso (Seg–Dom).</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="tcfg-goto-sub" data-mod="workout" data-sub="agenda">Abrir Agenda</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '05') {
    openModal(
      'Configurações — Diário',
      `
        <div class="col">
          <div class="card between">
            <div>
              <div class="small bold">Gerenciar Cadernos</div>
              <div class="tiny muted">Crie, renomeie ou exclua cadernos do diário.</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-action="diary-books-manage">Gerenciar</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Exportar Páginas em Texto</div>
              <div class="tiny muted">Copia todas as páginas do diário em Markdown limpo.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="tcfg-diary-export">Copiar</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">OCR de Foto de Caderno (IA)</div>
              <div class="tiny muted">Configure sua chave gratuita do Gemini para transcrever fotos.</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="tcfg-open-global" data-gtab="sync">Chave IA →</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '06') {
    const doneInbox = (state.inbox || []).filter(i => i.done).length;
    openModal(
      'Configurações — Projetos & Inbox',
      `
        <div class="col">
          <div class="card between">
            <div>
              <div class="small bold">Limpar Inbox concluídos (${doneInbox})</div>
              <div class="tiny muted">Remove apenas itens já marcados como feitos do Inbox.</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="tcfg-inbox-clear" ${!doneInbox ? 'disabled' : ''}>Limpar</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Quebra de Etapas com IA</div>
              <div class="tiny muted">Configure sua chave gratuita do Gemini para quebrar projetos grandes.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="tcfg-open-global" data-gtab="sync">Chave IA →</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Novo Projeto</div>
              <div class="tiny muted">Crie metas com etapas, prazo e orçamento.</div>
            </div>
            <button type="button" class="btn btn-xs btn-primary" data-action="prj-add">+ Projeto</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '07') {
    openModal(
      'Configurações — Vida (Eventos, Saúde, Tracker & Estantes)',
      `
        <div class="col">
          <div class="card col">
            <div class="small bold">Sua Cidade (Clima dos Eventos & Lugares)</div>
            <div class="row">
              <input class="input flex-1" id="tcfg-vida-city" value="${esc(state.userCity || '')}" placeholder="Ex: São Paulo, SP">
              <button type="button" class="btn btn-xs btn-primary" data-action="tcfg-save-city">Salvar</button>
            </div>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Importar / Conectar Estantes</div>
              <div class="tiny muted">AniList, MyAnimeList, Letterboxd/Goodreads CSV ou links externos.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="shelf-connect">Conectar</button>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Saúde & Tracker</div>
              <div class="tiny muted">Adicione grupos de saúde ou novos itens recorrentes no Tracker.</div>
            </div>
            <div class="row" style="gap:4px">
              <button type="button" class="btn btn-xs btn-ghost" data-action="hg-add">+ Saúde</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="radar-add">+ Tracker</button>
            </div>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Alertas de Medicação</div>
              <div class="tiny muted">Ative lembretes de horário para seus itens de Saúde.</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="tcfg-open-global" data-gtab="notificacoes">Alertas →</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
  }
}

const CLICK_ACTIONS = {
  'open-tab-config': (el, render) => openTabConfigModal(el.dataset.tab, render),
  'tcfg-toggle-lite': (_, render) => {
    state.ui.lowBattery = !state.ui.lowBattery;
    saveState();
    render();
    openTabConfigModal('01', render);
  },
  'tcfg-toggle-autotimer': (_, render) => {
    state.ui.autoTimer = !state.ui.autoTimer;
    saveState();
    openTabConfigModal('01', render);
  },
  'tcfg-open-global': (el, render) => {
    state.ui.settingsTab = el.dataset.gtab || 'perfil';
    openDriveModal(render);
  },
  'tcfg-workout-order': () => {
    openWorkoutWizardModal();
  },
  'tcfg-workout-loc': (el, render) => {
    state.ui.activeWorkoutLoc = el.dataset.loc;
    saveState();
    render();
    openTabConfigModal('04', render);
  },
  'tcfg-study-session': () => {
    openStudySessionModal();
  },
  'tcfg-goto-sub': (el, render) => {
    state.subTabs[el.dataset.mod] = el.dataset.sub;
    saveState();
    closeModal();
    render();
  },
  'tcfg-diary-export': () => {
    const md = (state.diary || [])
      .map(e => `## ${e.date} — ${e.title} (${e.mood})\n\n${e.content || ''}\n`)
      .join('\n---\n\n');
    safeCopy(md || 'Diário vazio.', 'Páginas do diário copiadas em Markdown!');
  },
  'tcfg-inbox-clear': (_, render) => {
    state.inbox = (state.inbox || []).filter(i => !i.done);
    saveState();
    render();
    openTabConfigModal('06', render);
    toast('Itens concluídos removidos do Inbox!', 'emerald');
  },
  'tcfg-save-city': (_, render) => {
    state.userCity = document.getElementById('tcfg-vida-city')?.value.trim() || '';
    saveState();
    render();
    toast('Cidade salva!', 'emerald');
  }
};

export function handleTabConfigClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
