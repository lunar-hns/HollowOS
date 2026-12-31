import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

let pending = [];
const calls = { schedule: 0 };
const LocalNotifications = {
  checkPermissions: async () => ({ display: 'granted' }),
  getPending: async () => ({ notifications: pending.map((n) => ({ id: n.id })) }),
  cancel: async ({ notifications }) => {
    const ids = new Set(notifications.map((n) => n.id));
    pending = pending.filter((n) => !ids.has(n.id));
  },
  schedule: async ({ notifications }) => { calls.schedule++; pending.push(...notifications); },
  createChannel: async () => {},
  checkExactNotificationSetting: async () => ({ exact_alarm: 'denied' })
};
installEnv({ capacitor: { Plugins: { LocalNotifications }, isNativePlatform: () => true, getPlatform: () => 'android' } });

const S = await import(appModule('js/state.js'));
const N = await import(appModule('js/services/notifications.js'));
const at = (h, m = 0) => new Date(2026, 11, 25, h, m);

function setup() {
  S.state.notifications = { enabled: true, medsEnabled: true, waterEveryHours: 0 };
  S.state.routines = [{ id: 'r1', name: 'Manhã', reminderTime: '07:30', completedDate: null, tasks: [] }];
  S.state.healthGroups = [{ id: 'g', name: 'G', items: [{ id: 'm1', name: 'Remédio', dose: '1 cp', timeHint: '08:00', taken: false }] }];
  S.state.tracker.waterBlocks = 0;
}

test('interpreta horários e ignora texto livre', () => {
  assert.deepEqual(N.parseReminderTime('08:00'), { hour: 8, minute: 0 });
  assert.deepEqual(N.parseReminderTime('8h30'), { hour: 8, minute: 30 });
  assert.deepEqual(N.parseReminderTime('21h'), { hour: 21, minute: 0 });
  assert.equal(N.parseReminderTime('Manhã'), null);
  assert.equal(N.parseReminderTime('25:00'), null);
});

test('agenda 7 dias à frente', () => {
  setup();
  const plan = N.buildReminderPlan(S.state, at(6));
  assert.equal(plan.length, 14);
  assert.equal(plan[0].at.getHours(), 7);
  assert.equal(plan[0].at.getMinutes(), 30);
});

test('pula só o aviso de hoje quando já foi feito', () => {
  setup();
  S.state.healthGroups[0].items[0].taken = true;
  const plan = N.buildReminderPlan(S.state, at(6));
  assert.equal(plan.length, 13);
  assert.ok(!plan.some((p) => p.key === 'med_m1_0'));
  assert.ok(plan.some((p) => p.key === 'med_m1_1'));
});

test('não agenda horários de hoje que já passaram', () => {
  setup();
  assert.ok(!N.buildReminderPlan(S.state, at(9)).some((p) => p.key.endsWith('_0')));
});

test('água a cada 2h entre 8h e 22h', () => {
  setup();
  S.state.notifications.waterEveryHours = 2;
  const today = N.buildReminderPlan(S.state, at(6)).filter((p) => p.key.startsWith('water_') && p.key.endsWith('_0'));
  assert.deepEqual(today.map((p) => p.at.getHours()), [8, 10, 12, 14, 16, 18, 20, 22]);
});

test('notificações desligadas: nada agendado', () => {
  setup();
  S.state.notifications.enabled = false;
  assert.equal(N.buildReminderPlan(S.state, at(6)).length, 0);
});

test('agenda no sistema, sem duplicar e sem tocar nas notificações de sessão', async () => {
  setup();
  const [t1, t2] = new Date().getHours() < 12 ? ['23:30', '23:45'] : ['00:15', '00:30'];
  S.state.routines[0].reminderTime = t1;
  pending = [{ id: 9002 }];
  assert.equal(await N.syncNativeReminders(), true);
  const ours = pending.filter((n) => n.id >= 500000);
  assert.ok(ours.length > 0);
  assert.ok(ours.every((n) => n.channelId === 'hollowos_reminders' && n.schedule.allowWhileIdle));
  assert.ok(pending.some((n) => n.id === 9002));

  const count = calls.schedule;
  await N.syncNativeReminders();
  assert.equal(calls.schedule, count, 'sem mudanças: não reagenda');

  S.state.routines[0].reminderTime = t2;
  await N.syncNativeReminders();
  assert.equal(calls.schedule, count + 1);
  assert.equal(pending.filter((n) => n.id >= 500000).length, ours.length, 'reagendou sem duplicar');
  assert.equal(N.nativeRemindersActive(), true, 'polling em JS desligado no Android');
  assert.equal(N.getExactAlarmStatus(), 'denied');
});

test('tocar no aviso leva à tela do assunto', () => {
  const src = structuredClone(S.state);
  const now = new Date(2026, 5, 10, 7, 0);
  src.notifications = { ...src.notifications, enabled: true, medsEnabled: true, routinesEnabled: true, datesEnabled: true };
  src.routines[0].reminderTime = '09:15';
  src.vida.people = [{ id: 'p9', name: 'Ana', birthday: '1990-06-12' }];
  src.vida.documents = [{ id: 'dc', name: 'CNH', expires: '2026-06-13' }];
  const plan = N.buildReminderPlan(src, now);
  const go = (start) => plan.find((p) => p.key.startsWith(start))?.go;
  assert.deepEqual(go(`rt_${src.routines[0].id}`), { tab: '01', routine: src.routines[0].id });
  assert.deepEqual(go('ev_p9'), { tab: '07', sub: 'relacoes' });
  assert.deepEqual(go('ev_dc'), { tab: '07', sub: 'documentos' });
  assert.ok(plan.every((p) => p.go?.tab), 'todo aviso tem destino');
});

test('fim de cronômetro com o app na tela: só o som do app, sem notificação por cima', () => {
  const before = pending.length;
  document.visibilityState = 'visible';
  N.fireSystemNotification('Treino', 'Descanso finalizado!');
  assert.equal(pending.length, before);
  document.visibilityState = 'hidden';
  N.fireSystemNotification('Treino', 'Descanso finalizado!');
  assert.equal(pending.length, before + 1);
  document.visibilityState = 'visible';
});
