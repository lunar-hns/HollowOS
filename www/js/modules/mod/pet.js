/** Vida › Pet. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const petModule = {
  id: 'pet',
  label: 'Pet',
  ico: 'paw',
  render: () => `<section class="panel">${renderVidaHeader('pet', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
