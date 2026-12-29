import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const { getPendingCheckins, skipCheckin, reopenCheckins, weekStartISO, isLastDayOfWeek } = await import(appModule('js/services/checkins.js'));
const { beautyIdeasForRoutine, routineShiftOf } = await import(appModule('js/services/models/rotinas.js'));

const makeState = () => ({
  ui: { lowBattery: false, hiddenMods: [], checkinDismissed: {} },
  vida: { wellness: {}, weeklyPulse: {} },
  diet: { bioimpedance: [] },
  radar: [],
  mods: { autocuidado: { cares: [] } }
});

test('check-ins: fila dinâmica avança item a item e some quando tudo respondido ou pulado', () => {
  const st = makeState();
  const today = '2026-12-28'; // segunda-feira
  const q1 = getPendingCheckins(st, today);
  assert.equal(q1[0].id, 'energy');
  assert.ok(q1.some((c) => c.id === 'mood'));
  assert.ok(q1.some((c) => c.id === 'week_rhythm'));
  assert.ok(q1.some((c) => c.id === 'week_weight'));

  // Responder energia baixa (2) insere a sugestão inteligente de Modo Lite na frente
  st.vida.wellness[today] = { energy: 2, mood: 0 };
  const q2 = getPendingCheckins(st, today);
  assert.equal(q2[0].id, 'lite_suggest');

  // Ativar Modo Lite remove a sugestão automaticamente
  st.ui.lowBattery = true;
  const q3 = getPendingCheckins(st, today);
  assert.equal(q3[0].id, 'mood');

  // Responder humor, ritmo da semana e pular peso -> fila fica vazia (some da Home)
  st.vida.wellness[today].mood = 4;
  st.vida.weeklyPulse[weekStartISO(today)] = 'ritmo';
  skipCheckin(st, 'week_weight', 'weekly', today);
  assert.deepEqual(getPendingCheckins(st, today), []);

  // Reabrir check-ins traz de volta o que foi pulado (sem pedir o que já foi respondido)
  reopenCheckins(st, today);
  const q4 = getPendingCheckins(st, today);
  assert.equal(q4.length, 1);
  assert.equal(q4[0].id, 'week_weight');
});

test('check-ins: inclui cuidados periódicos vencidos de autocuidado e radar', () => {
  const st = makeState();
  const today = '2026-12-28';
  st.vida.wellness[today] = { energy: 4, mood: 4 };
  st.vida.weeklyPulse[weekStartISO(today)] = 'leve';
  st.diet.bioimpedance.push({ date: today, weightKg: 72 });
  st.mods.autocuidado.cares.push({ id: 'c1', name: 'Cortar unhas', every: 10, history: ['2026-12-10'] });
  st.radar.push({ id: 'r1', name: 'Trocar escova', intervalDays: 60, history: ['2026-10-01'] });

  const q = getPendingCheckins(st, today);
  assert.equal(q.length, 2);
  assert.equal(q[0].title, 'Cortar unhas');
  assert.equal(q[1].title, 'Trocar escova');

  // Marcar como feito hoje remove da fila
  st.mods.autocuidado.cares[0].history.push(today);
  skipCheckin(st, 'care_radar_r1', 'daily', today);
  assert.deepEqual(getPendingCheckins(st, today), []);
});

test('beleza e autocuidado nas rotinas: sugere por turno e não repete o que já existe', () => {
  const manha = { name: 'Manhã', reminderTime: '07:30', tasks: [{ title: 'Lavar o rosto' }] };
  const noite = { name: 'Noite tranquila', reminderTime: '22:00', tasks: [] };
  assert.equal(routineShiftOf(manha), 'manha');
  assert.equal(routineShiftOf(noite), 'noite');
  const mIdeas = beautyIdeasForRoutine(manha);
  assert.ok(mIdeas.every(([t]) => t !== 'Lavar o rosto'));
  assert.ok(mIdeas.some(([t, , essential]) => t === 'Protetor solar' && essential === true));
  const nIdeas = beautyIdeasForRoutine(noite);
  assert.ok(nIdeas.some(([t]) => /Skincare/i.test(t)));
});

test('check-ins: revisão semanal aparece no último dia da semana (domingo) com dados e some ao salvar ou pular', () => {
  const sunday = '2026-12-27'; // domingo
  const monday = '2026-12-28'; // segunda
  assert.equal(isLastDayOfWeek(sunday), true);
  assert.equal(isLastDayOfWeek(monday), false);

  const week = weekStartISO(sunday);
  const st = {
    ...makeState(),
    weeklyReviews: [],
    tracker: {
      history: {
        '2026-12-25': { routines: 2, workout: true, study: false },
        '2026-12-26': { routines: 1, workout: false, study: true },
        [sunday]: { routines: 2, workout: true, study: true }
      }
    },
    mods: {
      autocuidado: { cares: [] },
      eu: { checks: { [week]: { scores: { saude: 4, mente: 5, casa: 3 }, focus: '' } } }
    }
  };
  st.vida.wellness['2026-12-26'] = { energy: 3, mood: 4 };
  st.vida.wellness[sunday] = { energy: 4, mood: 5 };
  st.vida.weeklyPulse[week] = 'ritmo';
  st.diet.bioimpedance.push({ date: sunday, weightKg: 70 });

  // Não aparece na segunda-feira
  assert.equal(getPendingCheckins(st, monday).some((c) => c.kind === 'week_review'), false);

  // Aparece no domingo com resumo da semana
  const qSun = getPendingCheckins(st, sunday);
  const rev = qSun.find((c) => c.kind === 'week_review');
  assert.ok(rev, 'inclui check-in week_review no domingo');
  assert.equal(rev.stats.moodAvg, 4.5);
  assert.equal(rev.stats.lifeFilled, 3);
  assert.equal(rev.stats.lifeTotal, 8);
  assert.equal(rev.stats.routines, 5);
  assert.equal(rev.stats.workouts, 2);
  assert.equal(rev.stats.studyDays, 2);

  // Pular remove da fila; reabrir devolve
  skipCheckin(st, 'week_review', 'weekly', sunday);
  assert.equal(getPendingCheckins(st, sunday).some((c) => c.kind === 'week_review'), false);
  reopenCheckins(st, sunday);
  assert.equal(getPendingCheckins(st, sunday).some((c) => c.kind === 'week_review'), true);

  // Salvar a revisão semanal remove definitivamente (mesmo após reabrir)
  st.weeklyReviews.push({ week, worked: 'Rotina da manhã', savedAt: '2026-12-27T20:00:00.000Z' });
  assert.equal(getPendingCheckins(st, sunday).some((c) => c.kind === 'week_review'), false);
  reopenCheckins(st, sunday);
  assert.equal(getPendingCheckins(st, sunday).some((c) => c.kind === 'week_review'), false);
});
