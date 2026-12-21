# HollowOS // v3.0 — Mapa do Código

Aplicativo pessoal (PWA) em **HTML + CSS + JavaScript puro (ES Modules)**, sem frameworks nem etapa de build. Os dados ficam salvos localmente no `localStorage` (`hollowos_v30_state`, com migração automática da v2.6) e podem ser sincronizados em tempo real com o **Google Drive (`appDataFolder`)**.

---

## Estrutura de pastas

```text
www/
├── index.html            # Shell HTML (topbar, nav desktop/mobile, main, modal, sessão e toasts)
├── manifest.json         # Configuração PWA
├── sw.js                 # Service Worker (cache offline do app shell)
├── icons/                # Ícones PNG do PWA
├── css/
│   ├── tokens.css        # Tokens de cor/fonte/espaçamento e utilitários
│   ├── layout.css        # Topbar, navegação, painéis, botões, inputs, badges
│   └── modules.css       # Estilos dos módulos, respiração animada, demos SVG, leitor do diário
└── js/
    ├── app.js            # Entrada principal e delegação global de eventos
    ├── state.js          # Persistência, migração v2.6 -> v3.0, rollover e listeners de sync
    ├── defaultState.js   # Estado inicial universal (inclui treinos PPL/UL Academia/Casa/Praça)
    ├── ui.js             # Helpers de modal (openModal, closeModal, confirmModal)
    ├── utils.js          # Datas, escape HTML, safeHref, YouTube parser, toast, clipboard
    ├── services/
    │   ├── drive.js          # OAuth Google Identity Services + Drive API v3 (push/pull/smart/auto-sync) + JSON backup
    │   ├── ai.js             # Integração Gemini API + abertura do Gemini Web com prompts prontos
    │   ├── trackers.js       # Sync real AniList (GraphQL), MyAnimeList (Jikan) e importador CSV
    │   ├── exerciseDemos.js  # Demonstrações animadas offline (SVG) + GIF/imagem/YouTube
    │   ├── session.js        # Sessão guiada fullscreen (rotinas, cozinha, respiração, vídeo, alongamento, treino)
    │   ├── sync.js           # Sincronização bidirecional rotinas ↔ água / saúde / radar / refeições
    │   ├── timer.js          # Som (Web Audio API) e timer de descanso
    │   └── ocr.js            # OCR de fotos do caderno via Gemini API
    └── modules/
        ├── rotina.js     # Aba 01: Tracker 7 dias e rotinas guiadas
        ├── saude.js      # Aba 01: Saúde (medicação/suplementos) e Radar de manutenção
        ├── noticias.js   # Aba 01: Briefing de notícias por categoria/cidade com Gemini
        ├── dieta.js      # Aba 02: Refeições de hoje, Grade completa (4 refeições), combos/IA e Quanto Preparar
        ├── estudos.js    # Aba 03: Cursos → Matérias → Aulas/Domínio + Drive, Hobbies por constância e Extras
        ├── treino.js     # Aba 04: Wizard (Mente + Alongamento + Local Academia/Casa/Praça), demos e cargas
        ├── diario.js     # Aba 05: Diário com modo leitura completo, cadernos, tags, favoritos, mês e OCR
        ├── projetos.js   # Aba 06: Projetos com marcos/tarefas/IA/orçamento, Inbox e Banco de Ideias
        └── vida.js       # Aba 07: Eventos & Presentes com IA, Estantes & Trackers e Finanças (Assinaturas + Freio)
```

---

## Como rodar localmente

```bash
cd www
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000`.
