/** Vida › Casa. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const casaModule = {
  id: 'casa',
  label: 'Casa',
  ico: 'home',
  render: () => `<section class="panel">${renderVidaHeader('casa', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
