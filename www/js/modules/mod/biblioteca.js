/** Vida › Biblioteca. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const bibliotecaModule = {
  id: 'biblioteca',
  label: 'Biblioteca',
  ico: 'book',
  render: () => `<section class="panel">${renderVidaHeader('biblioteca', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
