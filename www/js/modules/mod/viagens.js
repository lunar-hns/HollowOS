/** Vida › Viagens. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const viagensModule = {
  id: 'viagens',
  label: 'Viagens',
  ico: 'plane',
  render: () => `<section class="panel">${renderVidaHeader('viagens', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
