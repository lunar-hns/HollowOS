import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const W = await import(appModule('js/services/wellness.js'));
const P = await import(appModule('js/services/exercisePool.js'));

test('agora: remédio atrasado vem antes da rotina, e a água segue o ritmo do dia', () => {
  const src = { healthGroups: [{ id: 'g', items: [{ id: 'm', name: 'Remédio', timeHint: '08:00' }, { id: 'n', name: 'Noite', timeHint: '21:00' }] }], diet: { meals: [{ id: 'a', name: 'Almoço', time: '12:30' }] }, tracker: { waterBlocks: 0 } };
  const list = W.suggestNow(src, 12 * 60 + 30, { routine: { id: 'r', name: 'Manhã', next: 'Arrumar a cama', left: 2 } });
  assert.deepEqual(list.map((i) => i.kind), ['med', 'routine', 'meal', 'water']);
  src.tracker.waterBlocks = 6;
  assert.deepEqual(W.suggestNow(src, 7 * 60).map((i) => i.kind), []);
});

test('semana: soma movimento e só faz média dos dias registrados', () => {
  const src = { vida: { wellness: { '2026-12-26': { energy: 4, moveMin: 30, habits: ['luz'] }, '2026-12-24': { energy: 2, moveMin: 20 }, '2026-12-01': { moveMin: 500 } } }, tracker: { history: { '2026-12-25': { sleep: 7, workout: true } } } };
  const w = W.weekWellness(src, '2026-12-26');
  assert.deepEqual([w.moveMin, w.strengthDays, w.sleepAvg, w.energyAvg, w.habitCount.luz], [50, 1, 7, 3, 1]);
});

test('tempo restante: passo atual usa o relógio, sem duração conta 2 min', () => {
  assert.equal(W.remainingSeconds([{ durationSec: 60 }, { durationSec: 0 }, { durationSec: 300 }], 0, 30), 450);
});

test('GIF: busca pelo parâmetro atual da API e recusa exercício diferente', async () => {
  const asked = [];
  const reply = (names) => { globalThis.fetch = async (u) => { asked.push(String(u)); return { ok: true, json: async () => ({ data: names.map((n) => ({ name: n, gifUrl: `https://x/${n.replace(/ /g, '_')}.gif` })) }) }; }; };
  reply(['cable bench press', 'barbell bench press']);
  assert.equal(await P.findBestFluidGifUrl('barbell bench press'), 'https://x/barbell_bench_press.gif');
  assert.ok(asked[0].includes('?name=') && !asked[0].includes('search='));
  reply(['upward facing dog', 'impossible dips']);
  assert.equal(await P.findBestFluidGifUrl('barbell bench press'), '');
});
