import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installEnv, appModule } from '../helpers/env.mjs';
import { installFakeDrive, fakeGoogleIdentity } from '../helpers/fakeDrive.mjs';

installEnv();
const drive = installFakeDrive();
window.google = fakeGoogleIdentity;

const S = await import(appModule('js/state.js'));
const D = await import(appModule('js/services/drive.js'));
const MAIN = 'hollowos_v3_sync.json';
const PREV = 'hollowos_v3_sync_prev.json';
const noRender = () => {};
S.state.driveClientId = 'cid';
S.state.geminiApiKey = 'AIzaSECRET';

test('primeiro sync cria o backup sem segredos', async () => {
  S.state.inbox = [{ id: 'a1', text: 'aparelho A', tag: 'x' }];
  S.saveState({ immediate: true });
  assert.equal(await D.smartSyncDrive(noRender), true);
  assert.ok(drive.byName(MAIN));
  assert.ok(!drive.byName(MAIN).body.includes('AIzaSECRET'));
  assert.equal(S.hasLocalChangesSinceSync(), false);
});

test('sem alterações dos dois lados, nada é enviado', async () => {
  const t = drive.byName(MAIN).modifiedTime;
  await D.smartSyncDrive(noRender);
  assert.equal(drive.byName(MAIN).modifiedTime, t);
});

test('auto-push nunca sobrescreve alterações de outro aparelho', async () => {
  drive.editRemote(MAIN, (d) => {
    d.inbox = [{ id: 'b1', text: 'aparelho B', tag: 'x' }];
    d.dataUpdatedAt = new Date(Date.now() + 1000).toISOString();
  });
  S.state.activeTab = '05';
  S.saveState({ immediate: true });
  assert.equal(S.hasLocalChangesSinceSync(), false, 'trocar de aba não é alteração');
  assert.equal(await D.pushStateToDrive({ silent: true, interactive: false }), false);
  assert.equal(JSON.parse(drive.byName(MAIN).body).inbox[0].id, 'b1');
});

test('só a nuvem mudou: baixa e preserva aba e chave locais', async () => {
  await D.smartSyncDrive(noRender);
  assert.equal(S.state.inbox[0].id, 'b1');
  assert.equal(S.state.activeTab, '05');
  assert.equal(S.state.geminiApiKey, 'AIzaSECRET');
});

test('os dois mudaram: pergunta, e a versão descartada da nuvem fica guardada', async () => {
  drive.editRemote(MAIN, (d) => {
    d.inbox = [{ id: 'b2', text: 'B de novo', tag: 'x' }];
    d.dataUpdatedAt = new Date(Date.now() + 5000).toISOString();
  });
  S.state.inbox = [{ id: 'a2', text: 'A de novo', tag: 'x' }];
  S.saveState({ immediate: true });

  let clickKeepLocal = null;
  document.getElementById = (id) => (id === 'sync-conflict-local' ? { addEventListener: (_, fn) => { clickKeepLocal = fn; } } : null);
  const pending = D.smartSyncDrive(noRender);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(typeof clickKeepLocal, 'function', 'modal de conflito exibido');
  clickKeepLocal();
  await pending;

  assert.equal(JSON.parse(drive.byName(MAIN).body).inbox[0].id, 'a2');
  assert.equal(JSON.parse(drive.byName(PREV).body).inbox[0].id, 'b2');
});
