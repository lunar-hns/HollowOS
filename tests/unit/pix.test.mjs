import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPixPayload, crc16 } from '../../www/js/services/pix.js';

test('pix: reproduz o exemplo do manual do BR Code (mesmo CRC)', () => {
  const p = buildPixPayload({ key: '123e4567-e12b-12d1-a456-426655440000', name: 'Fulano de Tal', city: 'BRASILIA' });
  assert.equal(p, '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D');
});

test('pix: valor, mensagem sem acento e limites de nome/cidade', () => {
  const p = buildPixPayload({ key: 'apoio@example.com', name: 'José da Conceição Ferreira Lima', city: 'São José dos Campos', amount: 10, message: 'Obrigado pelo café ☕' });
  assert.ok(p.includes('540510.00'), 'valor com 2 casas');
  assert.ok(p.includes('Obrigado pelo cafe'), 'mensagem sem acento e sem emoji');
  assert.ok(p.includes('5925Jose da Conceicao Ferreir'), 'nome cortado em 25');
  assert.ok(p.includes('6015Sao Jose dos Ca6'), 'cidade cortada em 15');
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)), 'CRC confere');
});

test('pix: sem chave não gera código', () => {
  assert.throws(() => buildPixPayload({ key: '', name: 'X', city: 'Y' }));
});
