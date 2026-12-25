import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';

installEnv();
const S = await import(appModule('js/state.js'));
let notified = 0;
S.onStateSaved(() => notified++);

test('aparelho novo começa sem alterações', () => {
  S.saveState({ immediate: true });
  assert.equal(S.state.dataUpdatedAt, '');
  assert.equal(notified, 0);
});

test('trocar aba/navegação não conta como alteração nem dispara auto-sync', () => {
  S.state.activeTab = '04';
  S.state.ui.diaryView = 'book';
  S.state.subTabs.diet = 'plan';
  S.saveState({ immediate: true });
  assert.equal(S.state.dataUpdatedAt, '');
  assert.equal(notified, 0);
});

test('editar dados atualiza dataUpdatedAt e dispara auto-sync', () => {
  S.state.inbox.push({ id: 'n1', text: 'nova', tag: 'x' });
  S.saveState({ immediate: true });
  assert.ok(S.state.dataUpdatedAt);
  assert.equal(notified, 1);
});

test('preferência sincronizável (tema) conta como alteração', async () => {
  const before = S.state.dataUpdatedAt;
  await new Promise((r) => setTimeout(r, 5));
  S.state.ui.themeId = 'outro-tema';
  S.saveState({ immediate: true });
  assert.notEqual(S.state.dataUpdatedAt, before);
});

test('virada do dia zera checks sem contar como edição', () => {
  const ts = S.state.dataUpdatedAt;
  const n = notified;
  S.state.lastDate = '2000-01-01';
  S.state.routines.forEach((r) => r.tasks.forEach((t) => { t.done = true; }));
  assert.equal(S.checkRollover(), true);
  assert.equal(S.checkRollover(), false, 'segunda chamada no mesmo dia é no-op');
  assert.ok(S.state.routines.every((r) => r.tasks.every((t) => !t.done)));
  assert.equal(S.state.dataUpdatedAt, ts);
  assert.equal(notified, n);
});

test('payload do Drive e exportação nunca levam segredos', () => {
  S.state.geminiApiKey = 'AIzaSECRET';
  S.state.driveClientId = 'cid.apps';
  const sync = S.buildSyncPayload();
  const exp = S.buildExportPayload();
  for (const p of [sync, exp]) {
    assert.ok(!('geminiApiKey' in p));
    assert.ok(!('driveClientId' in p));
  }
  assert.ok(!('activeTab' in sync), 'sem estado de navegação');
  assert.ok(!('diaryView' in sync.ui));
  assert.equal(sync.ui.themeId, 'outro-tema', 'com preferências do usuário');
});

test('aplicar dados remotos preserva navegação e chave locais', () => {
  S.state.syncMeta = { baseDataTs: S.state.dataUpdatedAt, remoteModifiedTime: 'm1' };
  assert.equal(S.hasLocalChangesSinceSync(), false);
  const sync = S.buildSyncPayload();
  S.applyRemoteData({
    ...sync,
    inbox: [{ id: 'r1', text: 'do outro aparelho', tag: 'x' }],
    dataUpdatedAt: '2030-01-01T00:00:00.000Z',
    ui: { ...sync.ui, themeId: 'tema-remoto' }
  });
  assert.equal(S.state.inbox[0].id, 'r1');
  assert.equal(S.state.activeTab, '04');
  assert.equal(S.state.ui.diaryView, 'book');
  assert.equal(S.state.geminiApiKey, 'AIzaSECRET');
  assert.equal(S.state.ui.themeId, 'tema-remoto');
  assert.equal(S.state.dataUpdatedAt, '2030-01-01T00:00:00.000Z');
  const n = notified;
  S.saveState({ immediate: true });
  assert.equal(notified, n, 'salvar logo após baixar não dispara auto-push');
});

test('importar backup mantém chave local e base de sync, e conta como alteração', () => {
  S.state.syncMeta = { baseDataTs: S.state.dataUpdatedAt, remoteModifiedTime: 'm2' };
  S.applyBackupData({ version: '6.0', inbox: [{ id: 'imp', text: 'importado', tag: 'x' }] });
  assert.equal(S.state.inbox[0].id, 'imp');
  assert.equal(S.state.geminiApiKey, 'AIzaSECRET');
  assert.equal(S.state.syncMeta.remoteModifiedTime, 'm2');
  assert.equal(S.hasLocalChangesSinceSync(), true);
});

test('reset mantém a chave e marca alteração', () => {
  S.resetState();
  assert.equal(S.state.geminiApiKey, 'AIzaSECRET');
  assert.equal(S.hasLocalChangesSinceSync(), true);
});
