/** Vida › Saúde. Contrato em docs/MODULOS.md. */
import { renderVidaHeader } from '../vidaShell.js';

export const saudeModule = {
  id: 'saude',
  label: 'Saúde',
  ico: 'heart',
  render: () => `<section class="panel">${renderVidaHeader('saude', { pencil: false })}</section>`,
  status: () => ({ text: '' }),
  actions: {}
};
