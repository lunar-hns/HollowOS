import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROW_NAV_GROUPS, resolveRowNeighbor } from '../../www/js/services/rowSwipeNav.js';

function makeState(overrides = {}) {
  return {
    activeTab: '09',
    subTabs: {
      routine: 'hoje',
      diet: 'today',
      studies: 'cursos',
      workout: 'hoje',
      diary: '',
      projects: 'ativos',
      vida: 'hoje',
      ...(overrides.subTabs || {})
    },
    ui: {
      hiddenMods: [],
      openPersonId: '',
      openPetId: '',
      routineScreenOpen: false,
      openRoutineDetailId: '',
      routineItemEditor: null,
      diaryView: 'shelf',
      activeCourseId: '',
      workoutView: '',
      openWorkoutSplitId: '',
      openWorkoutGroupId: '',
      projectConfigOpen: false,
      activeProjectId: '',
      mindView: 'home',
      ...(overrides.ui || {})
    },
    ...(overrides.activeTab ? { activeTab: overrides.activeTab } : {})
  };
}

test('ROW_NAV_GROUPS contém as 4 fileiras esperadas', () => {
  assert.equal(ROW_NAV_GROUPS.length, 4);
  assert.deepEqual(
    ROW_NAV_GROUPS.map((g) => g.items.map((i) => i.key)),
    [
      ['09', '04', '02', '08'],
      ['03', '06', '05', '07:biblioteca'],
      ['07:eu', '07:relacoes', '07:pet'],
      ['07:organizacao', '07:extras']
    ]
  );
});

test('resolveRowNeighbor navega na fileira Corpo e respeita extremidades', () => {
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '09' }), 'prev'), null);
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '09' }), 'next')?.key, '04');

  assert.equal(resolveRowNeighbor(makeState({ activeTab: '04' }), 'prev')?.key, '09');
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '04' }), 'next')?.key, '02');

  assert.equal(resolveRowNeighbor(makeState({ activeTab: '02' }), 'prev')?.key, '04');
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '02' }), 'next')?.key, '08');

  assert.equal(resolveRowNeighbor(makeState({ activeTab: '08' }), 'prev')?.key, '02');
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '08' }), 'next'), null);
});

test('resolveRowNeighbor navega na fileira Foco incluindo 07:biblioteca', () => {
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '03' }), 'prev'), null);
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '03' }), 'next')?.key, '06');

  assert.equal(resolveRowNeighbor(makeState({ activeTab: '05' }), 'next')?.key, '07:biblioteca');
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'biblioteca' } }), 'prev')?.key,
    '05'
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'biblioteca' } }), 'next'),
    null
  );
});

test('resolveRowNeighbor navega no Hub Eu e Hubs da Vida', () => {
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'eu' } }), 'next')?.key,
    '07:relacoes'
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'relacoes' } }), 'next')?.key,
    '07:pet'
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'pet' } }), 'prev')?.key,
    '07:relacoes'
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'organizacao' } }), 'next')?.key,
    '07:extras'
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'extras' } }), 'prev')?.key,
    '07:organizacao'
  );
});

test('resolveRowNeighbor pula módulos ocultos em hiddenMods', () => {
  const stCorpo = makeState({ activeTab: '09', ui: { hiddenMods: ['04'] } });
  assert.equal(resolveRowNeighbor(stCorpo, 'next')?.key, '02');

  const stEu = makeState({
    activeTab: '07',
    subTabs: { vida: 'eu' },
    ui: { hiddenMods: ['relacoes'] }
  });
  assert.equal(resolveRowNeighbor(stEu, 'next')?.key, '07:pet');
});

test('resolveRowNeighbor ignora telas fora das fileiras e subpáginas individuais abertas', () => {
  assert.equal(resolveRowNeighbor(makeState({ activeTab: '01' }), 'next'), null);
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'hoje' } }), 'next'),
    null
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '07', subTabs: { vida: 'referencias' } }), 'next'),
    null
  );
  assert.equal(
    resolveRowNeighbor(
      makeState({ activeTab: '07', subTabs: { vida: 'relacoes' }, ui: { openPersonId: 'p1' } }),
      'next'
    ),
    null
  );
  assert.equal(
    resolveRowNeighbor(
      makeState({ activeTab: '07', subTabs: { vida: 'pet' }, ui: { openPetId: 'pet1' } }),
      'prev'
    ),
    null
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '09', ui: { routineScreenOpen: true } }), 'next'),
    null
  );
  assert.equal(
    resolveRowNeighbor(makeState({ activeTab: '05', ui: { diaryView: 'editor' } }), 'next'),
    null
  );
});
