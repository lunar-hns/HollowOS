import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateActions, executeAiActions, parseLocalCommand } from '../../www/js/services/aiActions.js';
import { buildAssistantContext } from '../../www/js/services/aiAssistant.js';
import { state, normalizeState } from '../../www/js/state.js';

test('aiActions: parseLocalCommand reconhece comandos offline em português', () => {
  const t1 = parseLocalCommand('Tema escuro e modo vidro');
  assert.ok(t1.actions.some((a) => a.tool === 'set_theme' && a.args.themeId === 'dark-default'));
  assert.ok(t1.actions.some((a) => a.tool === 'set_surface' && a.args.surface === 'glass'));

  const t2 = parseLocalCommand('modo minimalista e meta de água 3L');
  assert.ok(t2.actions.some((a) => a.tool === 'set_nav_mode' && a.args.navMode === 'hub'));
  assert.ok(t2.actions.some((a) => a.tool === 'set_goals' && a.args.waterGoalMl === 3000));

  const t3 = parseLocalCommand('água +500');
  assert.equal(t3.actions[0]?.tool, 'log_water');
  assert.equal(t3.actions[0]?.args.deltaMl, 500);

  const t4 = parseLocalCommand('adicionar tarefa Comprar café');
  assert.equal(t4.actions[0]?.tool, 'add_task');
  assert.equal(t4.actions[0]?.args.text, 'Comprar café');

  const t5 = parseLocalCommand('gastei 45,90 em padaria');
  assert.equal(t5.actions[0]?.tool, 'add_expense');
  assert.equal(t5.actions[0]?.args.amount, 45.9);

  const t6 = parseLocalCommand('abrir biblioteca');
  assert.equal(t6.actions[0]?.tool, 'navigate_to');
  assert.equal(t6.actions[0]?.args.target, 'biblioteca');
});

test('aiActions: validateActions rejeita tools desconhecidas e faz clamp de limites', () => {
  const out = validateActions([
    { tool: 'apagar_tudo', args: {} },
    { tool: 'set_goals', args: { waterGoalMl: 99999, sleepGoal: 2 } },
    { tool: 'set_auto_brief_hour', args: { hour: 30 } },
    { tool: 'log_water', args: { deltaMl: -100 } }
  ]);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].args, { waterGoalMl: 8000, sleepGoal: 4 });
  assert.equal(out[1].args.hour, 23);
  assert.ok(out[0].summary.includes('8000'));
});

test('aiActions: executeAiActions aplica lote e undo() restaura o estado anterior', () => {
  const backup = structuredClone(state);
  try {
    Object.assign(state, normalizeState({}));
    const prevTasks = state.standaloneTasks.length;
    const prevMedia = state.vida.mediaItems.length;
    const prevEntries = state.vida.money.entries.length;
    const { applied, undo } = executeAiActions([
      { tool: 'set_surface', args: { surface: 'glass' } },
      { tool: 'set_goals', args: { waterGoalMl: 3500 } },
      { tool: 'add_task', args: { text: 'Revisar notas' } },
      { tool: 'add_expense', args: { amount: 25.5, title: 'Café', category: 'Alimentação' } },
      { tool: 'add_library_item', args: { title: 'Duna', type: 'Livro', status: 'Na fila' } }
    ], { render: () => {}, withUndo: false });

    assert.equal(applied.length, 5);
    assert.equal(state.ui.surface, 'glass');
    assert.equal(state.tracker.waterGoalMl, 3500);
    assert.equal(state.standaloneTasks.length, prevTasks + 1);
    assert.equal(state.vida.money.entries.length, prevEntries + 1);
    assert.equal(state.vida.mediaItems.length, prevMedia + 1);

    undo();
    assert.equal(state.ui.surface, 'solid');
    assert.equal(state.tracker.waterGoalMl, 3000);
    assert.equal(state.standaloneTasks.length, prevTasks);
    assert.equal(state.vida.money.entries.length, prevEntries);
    assert.equal(state.vida.mediaItems.length, prevMedia);
  } finally {
    Object.keys(state).forEach((k) => { delete state[k]; });
    Object.assign(state, backup);
  }
});

test('aiAssistant: buildAssistantContext nunca vaza segredos, imagens base64 nem conteúdo do diário', () => {
  const ctx = buildAssistantContext({
    ...state,
    geminiApiKey: 'SECRET_GEM',
    driveClientId: 'SECRET_DRIVE',
    aiSecrets: { geminiKey: 'SECRET_AI_KEY', groqKey: 'SECRET_GROQ', openrouterKey: '', customBaseUrl: '' },
    profile: { name: 'Ana', avatarUrl: 'data:image/png;base64,ABCDEFG' },
    diary: [{ id: 'd1', title: 'Segredo', content: 'TEXTO_INTIMO_SECRETO' }]
  });
  const json = JSON.stringify(ctx);
  assert.equal(json.includes('SECRET_'), false);
  assert.equal(json.includes('data:image/'), false);
  assert.equal(json.includes('TEXTO_INTIMO_SECRETO'), false);
  assert.equal(ctx.nome, 'Ana');
});
