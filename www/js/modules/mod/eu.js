/** Vida › Eu. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const euModule = {
  id: 'eu',
  label: 'Eu',
  ico: 'user',
  render: () => `<section class="panel">${renderVidaHeader('eu', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
