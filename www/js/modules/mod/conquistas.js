/** Vida › Conquistas. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const conquistasModule = {
  id: 'conquistas',
  label: 'Conquistas',
  ico: 'trophy',
  render: () => `<section class="panel">${renderVidaHeader('conquistas', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
