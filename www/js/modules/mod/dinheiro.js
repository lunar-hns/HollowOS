/** Vida › Dinheiro. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const dinheiroModule = {
  id: 'dinheiro',
  label: 'Dinheiro',
  ico: 'barChart',
  render: () => `<section class="panel">${renderVidaHeader('dinheiro', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
