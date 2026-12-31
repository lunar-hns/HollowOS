import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isRoutineEssential,
  routineWeekCount,
  isRoutineRequiredToday,
  routineScheduleSummary
} from '../../www/js/services/models/rotinas.js';
import { dayItems, scoreOf } from '../../www/js/services/dayPlan.js';
import { settleRoutine } from '../../www/js/services/sessionBuilders.js';
import { state } from '../../www/js/state.js';

test('isRoutineEssential: default true para rotinas legadas', () => {
  assert.equal(isRoutineEssential({ name: 'Legada' }), true);
  assert.equal(isRoutineEssential({ name: 'Essencial', essential: true }), true);
  assert.equal(isRoutineEssential({ name: 'Opcional', essential: false }), false);
});

test('routineWeekCount: conta apenas datas da semana atual até today', () => {
  // 2026-12-31 é quinta-feira; semana começa em 2026-12-28 (segunda)
  const rt = {
    completedDates: ['2026-12-27', '2026-12-28', '2026-12-30', '2026-12-31', '2027-01-01'],
    completedDate: '2026-12-31'
  };
  assert.equal(routineWeekCount(rt, '2026-12-31'), 3);
});

test('isRoutineRequiredToday e routineScheduleSummary', () => {
  const opt = { essential: false, scheduleMode: 'daily' };
  assert.equal(isRoutineRequiredToday(opt, 'Qui', '2026-12-31'), false);
  assert.equal(routineScheduleSummary(opt, '2026-12-31'), 'Opcional');

  const daysRt = { essential: true, scheduleMode: 'days', scheduleDays: ['Seg', 'Qua', 'Sex'] };
  assert.equal(isRoutineRequiredToday(daysRt, 'Qua', '2026-12-30'), true);
  assert.equal(isRoutineRequiredToday(daysRt, 'Qui', '2026-12-31'), false);
  assert.equal(routineScheduleSummary(daysRt, '2026-12-31'), 'Essencial · Seg/Qua/Sex');

  const weeklyRt = {
    essential: true,
    scheduleMode: 'weekly',
    weeklyTarget: 3,
    completedDates: ['2026-12-28', '2026-12-29']
  };
  assert.equal(isRoutineRequiredToday(weeklyRt, 'Qui', '2026-12-31'), true);
  assert.equal(routineScheduleSummary(weeklyRt, '2026-12-31'), 'Essencial · 2/3 sem');

  const weeklyMet = { ...weeklyRt, completedDates: ['2026-12-28', '2026-12-29', '2026-12-30'] };
  assert.equal(isRoutineRequiredToday(weeklyMet, 'Qui', '2026-12-31'), false);
  assert.equal(routineScheduleSummary(weeklyMet, '2026-12-31'), 'Essencial · 3/3 sem');
});

test('settleRoutine: sincroniza completedDates e poda datas > 60 dias', () => {
  const rt = {
    id: 'rt_s',
    completedDate: null,
    completedDates: ['2026-09-01', '2026-12-28'],
    tasks: [{ id: 't1', title: 'Passo', done: true, essential: true }]
  };
  assert.equal(settleRoutine(rt, '2026-12-31'), true);
  assert.equal(rt.completedDate, '2026-12-31');
  assert.deepEqual(rt.completedDates, ['2026-12-28', '2026-12-31']);

  rt.tasks[0].done = false;
  assert.equal(settleRoutine(rt, '2026-12-31'), false);
  assert.equal(rt.completedDate, null);
  assert.deepEqual(rt.completedDates, ['2026-12-28']);
});

test('dayItems / scoreOf: rotina opcional não concluída recebe scoreWeight = 0', () => {
  const prevRoutines = state.routines;
  state.routines = [
    {
      id: 'rt_opt',
      name: 'Opcional',
      essential: false,
      scheduleMode: 'daily',
      tasks: [{ id: 't1', title: 'Ler 10 min', done: false, essential: true }]
    }
  ];
  try {
    const items = dayItems('2026-12-31');
    const optEntry = items.find((i) => i.key === 'rt_rt_opt');
    assert.ok(optEntry, 'rotina opcional deve aparecer em dayItems');
    assert.equal(optEntry.scoreWeight, 0, 'rotina opcional pendente deve ter scoreWeight = 0');
    assert.equal(typeof scoreOf(items), 'number');
  } finally {
    state.routines = prevRoutines;
  }
});
