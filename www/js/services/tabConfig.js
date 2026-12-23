import { state, saveState } from '../state.js';
import { esc, toast, dispatchAction } from '../utils.js';
import { icon } from '../icons.js';
import { openModal, closeModal } from '../ui.js';
import { playSfx } from './sound.js';

export function tabGearButton(tabId) {
  if (tabId === '04') {
    return `<button type="button" class="btn btn-ghost btn-icon tab-gear-btn" data-action="workout-wizard" aria-label="Opções de Corpo & Mente" title="Personalizar ordem Corpo & Mente">${icon('sliders', 15)}</button>`;
  }
  if (tabId === '05') {
    return `<button type="button" class="btn btn-ghost btn-icon tab-gear-btn" data-action="diary-books-manage" aria-label="Gerenciar cadernos e cores" title="Gerenciar cadernos e cores">${icon('sliders', 15)}</button>`;
  }
  return `<button type="button" class="btn btn-ghost btn-icon tab-gear-btn" data-action="open-tab-config" data-tab="${esc(tabId)}" aria-label="Opções desta seção" title="Opções desta seção">${icon('sliders', 15)}</button>`;
}

export function openTabConfigModal(tabId, render = () => {}) {
  playSfx('click');

  if (tabId === '01') {
    const hasCustomOrder = (Array.isArray(state.ui.navGroupOrder) && state.ui.navGroupOrder.length > 0) ||
      (Array.isArray(state.ui.navOrder) && state.ui.navOrder.length > 0);
    openModal(
      'Preferências — Início',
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
              <div class="small bold">Ordem das Abas</div>
              <div class="tiny muted">Segure e arraste qualquer aba na barra para mudar a ordem.</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="tcfg-reset-nav" ${!hasCustomOrder ? 'disabled' : ''}>Restaurar padrão</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '02') {
    const t = state.diet.targets || { kcal: 2100, proteinG: 145, carbsG: 220, fatG: 65, fiberG: 28 };
    openModal(
      'Preferências — Dieta',
      `
        <div class="col">
          <div class="card col">
            <div class="small bold">Metas Diárias (Macros & Fibras)</div>
            <div class="tiny muted">Usadas para calcular seu saldo diário no Cardápio e em Hoje.</div>
            <div class="grid-3 mt-2">
              <div class="field mb-0"><label class="label">Kcal</label><input class="input" type="number" min="800" id="tcfg-kcal" value="${esc(t.kcal)}"></div>
              <div class="field mb-0"><label class="label">Proteína (g)</label><input class="input" type="number" min="20" id="tcfg-prot" value="${esc(t.proteinG)}"></div>
              <div class="field mb-0"><label class="label">Carbo (g)</label><input class="input" type="number" min="20" id="tcfg-carb" value="${esc(t.carbsG)}"></div>
            </div>
            <div class="grid-2 mt-2">
              <div class="field mb-0"><label class="label">Gordura (g)</label><input class="input" type="number" min="15" id="tcfg-fat" value="${esc(t.fatG)}"></div>
              <div class="field mb-0"><label class="label">Fibras (g)</label><input class="input" type="number" min="10" id="tcfg-fib" value="${esc(t.fiberG)}"></div>
            </div>
            <button type="button" class="btn btn-xs btn-primary mt-2" data-action="tcfg-save-targets">Salvar Metas</button>
          </div>

          <div class="card col">
            <div class="small bold">Preencher Grade Semanal Automaticamente</div>
            <div class="row-wrap mt-1">
              <button type="button" class="btn btn-xs btn-cyan" data-action="diet-autofill" data-mode="weekdays">Seg–Sex</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="week">Semana Toda</button>
              <button type="button" class="btn btn-xs btn-ghost" data-action="diet-autofill" data-mode="random">↻ Variar</button>
            </div>
          </div>

          <div class="card between">
            <div>
              <div class="small bold">Limpar checks de compras</div>
              <div class="tiny muted">Desmarca todos os ingredientes da lista atual.</div>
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
    const mode = state.studyPlan?.defaultMode || 'pomodoro';
    openModal(
      'Preferências — Estudos',
      `
        <div class="col">
          <div class="card col">
            <div class="small bold">Ritmo Padrão de Foco</div>
            <div class="tiny muted">Define o preset aberto por padrão ao iniciar Foco & Estudos.</div>
            <div class="row-wrap mt-1">
              ${[
                ['sprint', 'Sprint TDAH (15/5)'],
                ['pomodoro', 'Pomodoro (25/5)'],
                ['deep', 'Deep Work (45/10)'],
                ['free', 'Livre']
              ].map(([k, lbl]) => `
                <button type="button" class="btn btn-xs ${mode === k ? 'btn-cyan' : 'btn-ghost'}" data-action="tcfg-study-mode" data-mode="${k}">${lbl}</button>
              `).join('')}
            </div>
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
      'Preferências — Projetos',
      `
        <div class="col">
          <div class="card between">
            <div>
              <div class="small bold">Limpar Inbox concluídos (${doneInbox})</div>
              <div class="tiny muted">Remove apenas itens já marcados como feitos do Inbox.</div>
            </div>
            <button type="button" class="btn btn-xs btn-ghost" data-action="tcfg-inbox-clear" ${!doneInbox ? 'disabled' : ''}>Limpar</button>
          </div>
        </div>
      `,
      `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Concluir</button>`
    );
    return;
  }

  if (tabId === '07') {
    openModal(
      'Preferências — Vida',
      `
        <div class="col">
          <div class="card col">
            <div class="small bold">Sua Cidade (Clima de Eventos & Notícias)</div>
            <div class="row mt-1">
              <input class="input flex-1" id="tcfg-vida-city" value="${esc(state.userCity || '')}" placeholder="Ex: São Paulo, SP">
              <button type="button" class="btn btn-xs btn-primary" data-action="tcfg-save-city">Salvar</button>
            </div>
          </div>
          <div class="card between">
            <div>
              <div class="small bold">Conectar / Importar Estantes</div>
              <div class="tiny muted">AniList, MyAnimeList, Letterboxd/Goodreads CSV ou links externos.</div>
            </div>
            <button type="button" class="btn btn-xs btn-cyan" data-action="shelf-connect">Conectar</button>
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
  'tcfg-reset-nav': (_, render) => {
    state.ui.navOrder = [];
    state.ui.navGroupOrder = [];
    saveState();
    render();
    openTabConfigModal('01', render);
    toast('Ordem padrão das abas restaurada!', 'emerald');
  },
  'tcfg-save-targets': (_, render) => {
    state.diet.targets = {
      kcal: Math.max(800, Number(document.getElementById('tcfg-kcal')?.value) || 2100),
      proteinG: Math.max(20, Number(document.getElementById('tcfg-prot')?.value) || 145),
      carbsG: Math.max(20, Number(document.getElementById('tcfg-carb')?.value) || 220),
      fatG: Math.max(15, Number(document.getElementById('tcfg-fat')?.value) || 65),
      fiberG: Math.max(10, Number(document.getElementById('tcfg-fib')?.value) || 28)
    };
    saveState();
    closeModal();
    render();
    toast('Metas nutricionais atualizadas!', 'emerald');
  },
  'tcfg-study-mode': (el, render) => {
    if (!state.studyPlan) state.studyPlan = { defaultMode: 'pomodoro', week: {} };
    state.studyPlan.defaultMode = el.dataset.mode;
    saveState();
    openTabConfigModal('03', render);
    toast('Ritmo padrão de estudos salvo!', 'emerald');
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
