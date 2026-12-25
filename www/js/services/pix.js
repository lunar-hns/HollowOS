/**
 * Pix "copia e cola" (BR Code estático, padrão EMV do Banco Central).
 * Gera o texto que qualquer app de banco lê, pelo QR code ou colado. Não passa por servidor:
 * o pagamento vai direto da conta de quem doa para a chave configurada.
 */

/** Campo EMV: id (2 dígitos) + tamanho (2 dígitos) + valor. */
function tlv(id, value) {
  const v = String(value);
  return `${id}${String(v.length).padStart(2, '0')}${v}`;
}

/** Sem acentos e só ASCII imprimível: o BR Code não aceita outros caracteres. */
function plain(text, max) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, max);
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), exigido no fim do BR Code. */
export function crc16(payload) {
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Monta o código Pix.
 * @param {object} o
 * @param {string} o.key chave Pix (e-mail, telefone +55…, CPF/CNPJ ou aleatória)
 * @param {string} o.name nome de quem recebe (até 25 caracteres)
 * @param {string} o.city cidade de quem recebe (até 15 caracteres)
 * @param {number} [o.amount] valor em reais; sem valor, quem paga escolhe
 * @param {string} [o.message] texto que aparece para quem recebe
 */
export function buildPixPayload({ key, name, city, amount, message = '' }) {
  const k = String(key || '').trim();
  if (!k) throw new Error('Chave Pix não configurada.');
  const info = tlv('00', 'br.gov.bcb.pix') + tlv('01', k);
  // O campo 26 tem no máximo 99 caracteres: a mensagem usa o que sobrar.
  const room = 99 - info.length - 4;
  const msg = plain(message, Math.max(0, room));
  const account = info + (msg ? tlv('02', msg) : '');

  let payload = tlv('00', '01')
    + tlv('26', account)
    + tlv('52', '0000')
    + tlv('53', '986');
  const value = Number(amount);
  if (Number.isFinite(value) && value > 0) payload += tlv('54', value.toFixed(2));
  payload += tlv('58', 'BR')
    + tlv('59', plain(name, 25) || 'HollowOS')
    + tlv('60', plain(city, 15) || 'BRASIL')
    + tlv('62', tlv('05', '***'))
    + '6304';
  return payload + crc16(payload);
}
