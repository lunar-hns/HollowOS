/** Vida › Carreira. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const carreiraModule = {
  id: 'carreira',
  label: 'Carreira',
  ico: 'briefcase',
  render: () => `<section class="panel">${renderVidaHeader('carreira', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
