/** Vida › Relações. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const relacoesModule = {
  id: 'relacoes',
  label: 'Relações',
  ico: 'users',
  render: () => `<section class="panel">${renderVidaHeader('relacoes', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
