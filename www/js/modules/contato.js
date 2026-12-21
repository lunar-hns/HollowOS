import { esc, safeCopy, dispatchAction } from '../utils.js';
import { openModal } from '../ui.js';
import { icon } from '../icons.js';
import { playSfx } from '../services/sound.js';

const CONTACT_EMAIL = 'Luans.almeida@outlook.com';
const SITE_URL = 'https://hollowns.com';
const GITHUB_URL = 'https://github.com/lunar-hns/HollowOS';

export function openContactModal() {
  playSfx('click');
  openModal(
    'Sobre o HollowOS & Contato',
    `
      <div class="col">
        <div class="card col" style="border-color:var(--primary-line);background:var(--primary-soft)">
          <div class="row" style="gap:8px">
            <span class="badge badge-cyan">HOLLOWOS v4.5</span>
            <span class="tiny mono muted">Offline-first · Anti-TDAH</span>
          </div>
          <p class="small">
            Encontrou algum bug, algo estranho na interface ou tem uma sugestão para deixar o HollowOS ainda melhor? Mande uma mensagem — seu feedback ajuda a evoluir o projeto!
          </p>
        </div>

        <div class="card col">
          <div class="small bold">${icon('mail', 14)} Contato direto (Bugs & Sugestões)</div>
          <div class="between" style="flex-wrap:wrap;gap:8px">
            <code class="small primary">${CONTACT_EMAIL}</code>
            <div class="row" style="gap:6px">
              <button type="button" class="btn btn-xs btn-ghost" data-action="contact-copy-email">Copiar email</button>
              <a class="btn btn-xs btn-primary" href="mailto:${CONTACT_EMAIL}?subject=HollowOS%20-%20Feedback%20ou%20Bug">Enviar Email ↗</a>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card col">
            <div class="small bold">${icon('globe', 14)} Conheça meu trabalho</div>
            <p class="tiny muted">Quer conhecer mais sobre mim, outros projetos, artes e estantes?</p>
            <a class="btn btn-sm btn-cyan mt-1" href="${SITE_URL}" target="_blank" rel="noopener noreferrer">Visitar hollowns.com ↗</a>
          </div>

          <div class="card col">
            <div class="small bold">${icon('code', 14)} Código Aberto (GitHub)</div>
            <p class="tiny muted">Acompanhe atualizações, baixe o APK nas Releases ou abra uma Issue.</p>
            <div class="row-wrap mt-1">
              <a class="btn btn-xs btn-primary" href="${GITHUB_URL}" target="_blank" rel="noopener noreferrer">Repositório ↗</a>
              <a class="btn btn-xs btn-ghost" href="${GITHUB_URL}/releases" target="_blank" rel="noopener noreferrer">Releases / APK ↗</a>
              <a class="btn btn-xs btn-ghost" href="${GITHUB_URL}/issues" target="_blank" rel="noopener noreferrer">Issues ↗</a>
            </div>
          </div>
        </div>

        <div class="card between" style="border-style:dashed;opacity:0.88">
          <div>
            <div class="small bold">${icon('heart', 14)} Apoiar o Projeto (Doação)</div>
            <div class="tiny muted">Em breve teremos um link para quem quiser apoiar o desenvolvimento contínuo do HollowOS.</div>
          </div>
          <span class="badge badge-amber">Em breve</span>
        </div>

        <details class="card">
          <summary class="tiny bold muted" style="cursor:pointer">APIs gratuitas & bibliotecas usadas no HollowOS</summary>
          <div class="col mt-2 tiny muted" style="gap:4px">
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="primary">• Google Gemini API (AI Studio) — IA opcional ↗</a>
            <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">• Open-Meteo — Clima ao vivo e previsão para eventos (sem chave) ↗</a>
            <a href="https://nominatim.openstreetmap.org/" target="_blank" rel="noopener noreferrer">• OpenStreetMap / Nominatim — Busca real de lugares (sem chave) ↗</a>
            <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer">• Free Exercise DB & ExerciseDB — GIFs e fotos de exercícios ↗</a>
            <a href="https://anilist.co/" target="_blank" rel="noopener noreferrer">• AniList / OpenLibrary / TVMaze / iTunes — Capas reais das Estantes ↗</a>
            <a href="https://capacitorjs.com/" target="_blank" rel="noopener noreferrer">• Capacitor — Empacotamento PWA + Android APK ↗</a>
          </div>
        </details>
      </div>
    `,
    `<button type="button" class="btn btn-primary btn-sm" data-action="close-modal">Fechar</button>`
  );
}

const CLICK_ACTIONS = {
  'open-contact-modal': () => openContactModal(),
  'contact-copy-email': () => safeCopy(CONTACT_EMAIL, 'Email copiado!')
};

export function handleContatoClick(act, el, render) {
  return dispatchAction(CLICK_ACTIONS, act, el, render);
}
