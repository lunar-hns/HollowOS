/** Vida › Autocuidado. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const autocuidadoModule = {
  id: 'autocuidado',
  label: 'Autocuidado',
  ico: 'sparkles',
  render: () => `<section class="panel">${renderVidaHeader('autocuidado', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
