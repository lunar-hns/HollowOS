import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer, openApp } from '../helpers/server.mjs';

let server;
let browser;
before(async () => { server = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const go = (page, tab, sub) => page.evaluate(async ([t, s]) => {
  const S = await import('./js/state.js');
  S.state.activeTab = t; if (s) S.state.subTabs.vida = s;
  (await import(document.querySelector('script[type=module]').getAttribute('src'))).render();
}, [tab, sub]);
const pets = (page) => page.evaluate(async () => (await import('./js/state.js')).state.mods.pet.pets);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** Tela inicial com a lista de tarefas inteira (ela dobra quando passa de 6 linhas). */
async function openHome(page) {
  await go(page, '01');
  const more = page.locator('[data-action="tasks-more"][aria-expanded="false"]');
  if (await more.count()) await more.click();
}

test('pet: cadastro com foto, cuidado na tela inicial, saúde, gasto e desfazer', async () => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const { page, errors } = await openApp(ctx, server.url);
  await go(page, '07', 'pet');
  await page.click('[data-action="pet-add"]');
  await page.fill('#pet-n', 'Rex');
  await page.setInputFiles('#pet-file', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.waitForFunction(() => document.getElementById('pet-img').src.startsWith('data:image/'));
  await page.click('#vg-save');
  assert.ok((await pets(page))[0].photo.startsWith('data:image/'));

  // Cuidados prontos: cada toque soma uma vez (botão só aparece no modo edição).
  await page.click('[data-action="vida-toggle-edit"]');
  await page.click('[data-action="pet-model"]');
  await page.locator('[data-action="pet-care"]').first().click();
  assert.ok((await page.textContent('#app-main')).includes('1 de 2 vezes'));

  // Voltar para a lista de pets (igual à seleção de Relações) e adicionar o segundo animal.
  await page.click('[data-action="pet-open"][data-id=""]');
  await page.click('[data-action="pet-add"]');
  await page.fill('#pet-n', 'Mia');
  await page.click('#vg-save');
  await page.click('[data-action="vida-toggle-edit"]');
  await page.click('[data-action="pet-care-add"]');
  await page.fill('#pet-n', 'Remédio'); await page.click('#vg-save');
  await openHome(page);
  await page.click('[data-action="day-left-open"]');
  assert.ok((await page.textContent('#modal-body')).includes('Cuidar de Rex'));
  await page.locator('.day-left-row[data-action="day-toggle"][data-mod="pet"]').first().click();
  await page.click('.modal-head [data-action="close-modal"]');
  const today = await page.evaluate(async () => (await import('./js/utils.js')).todayISO());
  const mia = (await pets(page))[1];
  assert.equal(mia.log[today][mia.cares[0].id], 1);

  // Vacina com próxima em um toque vai para a agenda.
  await go(page, '07', 'pet');
  if (!(await page.locator('#pet-mais').count())) {
    await page.click('[data-action="vida-toggle-edit"]');
  }
  await page.click('#pet-mais > summary');
  await page.click('[data-action="pet-health-add"]');
  await page.click('[data-action="pet-next"][data-m="1"]');
  await page.click('#vg-save');
  const agenda = await page.evaluate(async (t) => (await import('./js/services/registry.js')).modulesAgenda(t, 40).filter((i) => i.kind === 'pet').map((i) => i.title), today);
  assert.deepEqual(agenda, ['Vacina de Mia']);

  // Gasto mora em Dinheiro, com a categoria Pets.
  await page.click('[data-action="pet-money-add"]');
  await page.fill('#pet-a', '50'); await page.click('#vg-save');
  const e = await page.evaluate(async () => (await import('./js/state.js')).state.vida.money.entries[0]);
  assert.deepEqual([e.amount, e.category, e.petId, e.type], [50, 'Pets', mia.id, 'saida']);

  await page.click('[data-action="pet-sheet-edit"]');
  await page.fill('#pet-r', 'Siamês'); await page.click('#vg-save');
  assert.deepEqual([(await pets(page))[1].breed, (await pets(page))[1].id], ['Siamês', mia.id]);

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.click('[data-action="pet-edit"]');
  await page.click('#vg-del');
  assert.equal((await pets(page)).length, 1);
  await page.locator('.toast', { hasText: 'apagado' }).locator('.toast-undo-btn').click();
  assert.equal((await pets(page)).length, 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});
