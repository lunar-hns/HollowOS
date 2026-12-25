import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

const storage = installEnv();
const KEY = 'hollowos_v30_state';

test('estado corrompido não é sobrescrito até a cópia ser guardada', async () => {
  storage.set(KEY, '{"routines":[{"broken"');
  const S = await import(appModule('js/state.js') + '?corrupt');
  assert.equal(S.getStartupIssue()?.type, 'corrupt');
  S.saveState({ immediate: true });
  assert.equal(storage.get(KEY), '{"routines":[{"broken"', 'original intacto');
  S.resolveStartupIssue();
  S.saveState({ immediate: true });
  assert.ok(storage.get(KEY).startsWith('{"'), 'volta a gravar depois de resolvido');
});

test('estado antigo (sem dataUpdatedAt) não parece aparelho vazio no sync', async () => {
  storage.set(KEY, JSON.stringify({ version: '6.0', updatedAt: '2026-12-20T10:00:00.000Z', lastDate: '2026-12-20', inbox: [{ id: 'i1', text: 'x' }] }));
  const S = await import(appModule('js/state.js') + '?legacy');
  assert.equal(S.state.dataUpdatedAt, '2026-12-20T10:00:00.000Z');
  assert.equal(S.hasLocalChangesSinceSync(), true);
});
