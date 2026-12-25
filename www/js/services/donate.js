/**
 * "Apoiar o HollowOS": doação via Pix, em Configurações › Sobre.
 * A doação não libera nada no app (todo mundo tem tudo); 100% vai direto para a chave
 * configurada em config.js, sem passar por servidor.
 */
import { PIX_KEY, PIX_NAME, PIX_CITY, DONATIONS_ON_ANDROID } from '../config.js';
import { buildPixPayload } from './pix.js';
import qrcode from '../vendor/qrcode.js';
import { esc, safeCopy } from '../utils.js';
import { openModal } from '../ui.js';
import { icon } from '../icons.js';

const AMOUNTS = [5, 10, 20, 50];
let currentAmount = 10;

export function donationsAvailable() {
  if (!String(PIX_KEY).trim()) return false;
  const native = !!window.Capacitor?.isNativePlatform?.();
  return !native || DONATIONS_ON_ANDROID;
}

export function renderDonateCard() {
  if (!donationsAvailable()) return '';
  return `
    <div class="card col donate-card" style="gap:10px">
      <div class="row" style="gap:10px;align-items:flex-start">
        <span class="sync-ico donate-ico">${icon('heart', 18)}</span>
        <div class="col" style="gap:3px">
          <div class="small bold">Apoiar o HollowOS</div>
          <div class="tiny muted">O app é gratuito, sem anúncios e sem venda de dados. Se ele te ajuda no dia a dia, você pode apoiar com qualquer valor pelo Pix. A doação não libera nada: o app é igual para todo mundo.</div>
        </div>
      </div>
      <button type="button" class="btn btn-primary" data-action="donate-open">${icon('heart', 14)} Apoiar com Pix</button>
    </div>`;
}

function pixCode(amount) {
  return buildPixPayload({ key: PIX_KEY, name: PIX_NAME, city: PIX_CITY, amount, message: 'Apoio ao HollowOS' });
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  // Preto no branco com margem: é o que todo app de banco lê sem erro.
  return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: 'QR code do Pix', title: 'QR code do Pix' });
}

export function openDonateModal(amount = currentAmount) {
  if (!donationsAvailable()) return;
  currentAmount = amount;
  const code = pixCode(amount);
  openModal('Apoiar o HollowOS', `
    <div class="col" style="gap:14px">
      <div class="tiny muted">Escolha um valor ou deixe livre para digitar no seu banco.</div>
      <div class="donate-amounts" role="radiogroup" aria-label="Valor da doação">
        ${AMOUNTS.map((v) => `<button type="button" class="donate-amount" role="radio" aria-checked="${amount === v}" data-action="donate-amount" data-amount="${v}">R$ ${v}</button>`).join('')}
        <button type="button" class="donate-amount" role="radio" aria-checked="${!amount}" data-action="donate-amount" data-amount="0">Livre</button>
      </div>
      <div class="donate-qr">${qrSvg(code)}</div>
      <div class="tiny muted" style="text-align:center">Abra o app do seu banco › Pix › Ler QR code${amount ? '' : ' (você digita o valor lá)'}.</div>
      <button type="button" class="btn btn-primary" data-action="donate-copy">Copiar código Pix</button>
      <details class="vida-details">
        <summary><span class="small">Ver o código e a chave</span></summary>
        <div class="col mt-2" style="gap:6px">
          <code class="tiny donate-code" id="donate-code">${esc(code)}</code>
          <div class="tiny muted">Chave: <span class="mono">${esc(PIX_KEY)}</span> · ${esc(PIX_NAME)}</div>
        </div>
      </details>
      <div class="tiny muted" style="text-align:center">Obrigado! Cada apoio ajuda a manter o app gratuito e sem anúncios.</div>
    </div>`);
}

export const donateActions = {
  'donate-open': () => openDonateModal(),
  'donate-amount': (el) => openDonateModal(Number(el.dataset.amount) || 0),
  'donate-copy': () => safeCopy(pixCode(currentAmount), 'Código Pix copiado! Cole no app do seu banco.')
};
