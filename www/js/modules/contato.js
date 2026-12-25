import { state } from '../state.js';
import { safeCopy, dispatchAction } from '../utils.js';
import { openSettingsModal } from '../services/settings.js';

const CONTACT_EMAIL = 'Luans.almeida@outlook.com';

export function openContactModal(render = () => {}) {
  state.ui.settingsTab = 'sobre';
  openSettingsModal(render);
}

const CLICK_ACTIONS = {
  'open-contact-modal': (_, render) => openContactModal(render),
  'contact-copy-email': () => safeCopy(CONTACT_EMAIL, 'Email copiado!')
};

export function handleContatoClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
