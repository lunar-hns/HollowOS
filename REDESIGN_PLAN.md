# HollowOS — Plano Mestre de Evolução, Personalidade & Polimento (14 Etapas)

Documento vivo de planejamento e verificação. Cada etapa deve ser executada isoladamente, verificada contra todos os itens abaixo (`node --check`, integridade de estado, responsividade mobile/desktop, modo Glass/Solid e Geometria) e marcada como `[x]` somente após validada.

---

## Regras Inegociáveis (Todas as Etapas)
- **Zero quebra de dados:** preservar 100% de `hollowos_v30_state`, Drive Sync, backup JSON e IDs/rotas `'01'`–`'07'`.
- **Zero bundler:** ES Modules nativos em `www/js/`; novos arquivos sempre registrados em `www/sw.js` com bump de `CACHE_NAME`.
- **Mobile-first 60fps:** alvos ≥ 44px, inputs ≥ 16px no mobile, animações apenas `transform`/`opacity`, zero `backdrop-filter` em elementos N2 no modo Glass.
- **Personalidade distinta por área:** cada página tem ritmo visual, cabeçalho, assinatura e fluxo próprio — nunca tudo igual.

---

## Checklist Detalhado das 14 Etapas

### Etapa 01 — Rodapé Mobile + Respiração Guiada + Modo Auto-Hide (Imersão)
- [x] **Ocultar rodapé no mobile:** esconder `.app-footer` em `@media (max-width: 720px)` e garantir acesso rápido a "Guia" e "Sobre & Contato" dentro das Configurações (`drive.js`).
- [x] **Corrigir sobreposição na Respiração Guiada:**
  - Elevar `.session-overlay` para `z-index: 110` (`.modal-backdrop` para `115`, `.toast-wrap` para `130`), e ocultar `.topbar`, `.mob-nav`, `.music-mini-bar` e `.app-fab` quando a sessão estiver ativa (`body.session-open`).
  - Redesenhar o palco de respiração (`.breath-wrap`, `.breath-stage`, anéis concêntricos pulsantes, área segura dedicada de `220px`, instrução de fase grande e ciclo discreto) impedindo qualquer sobreposição com topo ou dock inferior.
- [x] **Modo Auto-Hide (Imersão na Sessão):**
  - Quando a sessão (respiração, meditação, foco, rotina) estiver rodando (`session.running`), iniciar timer de inatividade de 3,5s.
  - Ao expirar, aplicar `.session-overlay.is-immersed`: esconder suavemente (`opacity: 0; pointer-events: none; transition: opacity 0.45s`) o topo (`.zen-topbar`), trilho superior (`.zen-seg-track`), barra "Próximo" e controles secundários, mantendo apenas o elemento central de foco/respiração puro (e um hint sutil na primeira vez).
  - Qualquer toque, movimento de ponteiro ou tecla acorda a interface instantaneamente e reinicia o timer; pausar ou abrir a gaveta de passos desativa a imersão automaticamente.

### Etapa 02 — Execução em Background (Notificação Ativa / Widget) + MediaSession
- [x] **Notificação Persistente (Android Capacitor + Web):**
  - Expandir `notifications.js` com `showOngoingSessionNotification(title, body, endTimeMs)` e `clearOngoingSessionNotification()` usando `ongoing: true`, `autoCancel: false` no Capacitor `LocalNotifications` (criando canal dedicado de alta visibilidade sem som repetitivo) + fallback Web Notification / Service Worker.
  - Integrar com `navigator.mediaSession` (metadados do passo atual + ações `play`/`pause`/`nexttrack` na tela de bloqueio e central de mídia do celular!).
  - Ao sair do app (`document.visibilityState === 'hidden'`) com sessão/timer ativo: atualizar notificação persistente com nome do passo e horário previsto de término + agendar alarme exato para o fim. Ao voltar (`visible`): sincronizar relógio por timestamp real e atualizar notificação.
  - Persistir sessão ativa leve em `localStorage` (`hollowos_active_session_v1`) para sobreviver se o WebView recarregar em background ao abrir outro app.

### Etapa 03 — Integração Fluida entre Todos os Módulos, Rotinas e Modo Foco
- [x] **Notícias (Briefing Diário) integrado à Rotina e ao Modo Foco:**
  - Adicionar novo tipo de passo de sessão `kind: 'news-briefing'` no `session.js` e opção de sub-rotina/encaixe "Briefing Diário (Notícias)" em `sessionBuilders.js` e `rotina.js` (`openAddSubroutineModal` + `routine-routing-hub`).
  - Dentro do modo foco, o passo `news-briefing` exibe as manchetes curadas do dia + resumo rápido (com opção de abrir matéria ou atualizar) + cronômetro de leitura (ex: 5 min), permitindo concluir a leitura na rotina sem sair do fluxo!
- [x] **Ações "Focar / Iniciar na Sessão" em todos os módulos:**
  - Botão rápido de iniciar sessão de foco direto para Projetos (próxima micro-ação), Cadernos (bloco de escrita guiada 10m), Notícias (Briefing 5m), Estudos, Treino e Dieta/Cozinha — tudo unificado no motor `session.js`.

### Etapa 04 — Efeito Personalizável ao Passar o Dedo / Ponteiro na Tela (Charme)
- [x] Criar serviço dedicado `www/js/services/touchFx.js` (e registrar em `www/sw.js`):
  - Canvas fixo fullscreen (`#touch-fx-canvas`, `pointer-events: none`, `z-index: 125`, `requestAnimationFrame` ocioso quando não há partículas para 0% de CPU em repouso!).
  - Modos selecionáveis:
    1. `off` — Desligado
    2. `trail` — Traço Neon (rastro luminoso suave que afina e dissolve)
    3. `stars` — Estrelinhas (estrelas que pulam com leve gravidade, rotação e brilho)
    4. `sparks` — Faíscas (micro-partículas cintilantes ao arrastar e estourar no toque)
    5. `ripples` — Ondas (anéis suaves de toque que expandem)
  - Opções: **Cor** (`accent` do tema | `rainbow` arco-íris | `gold` dourado | `ice` gelo) e **Intensidade** (`subtle` | `normal` | `vivid`).
  - Integrar controles na aba Aparência das Configurações (`drive.js`) com teste instantâneo ao vivo!

### Etapa 05 — Novos Temas Padrão + Claro/Escuro Automático (Dispositivo) + Criador de Temas Renovado
- [x] **Novos Temas Padrão Curados (`themes.js`):**
  - Substituir/renovar os temas padrão com paletas modernas e sofisticadas (4 escuros + 3 claros), mantendo fallback seguro para IDs antigos salvos:
    - Escuros: **Obsidian** (neutro profundo + menta elétrica `#3ee8c0`), **Midnight** (azul noite profundo + ciano celeste `#38bdf8`), **Ember** (grafite quente + âmbar laranja `#f97316`), **Amethyst** (roxo meia-noite + lavanda `#c084fc`), **Rose** (carvão + rosa vibrante `#fb7185`).
    - Claros: **Paper** (papel editorial quente `#f6f4ef` + azul tinta `#1d6fd6`), **Alabaster** (branco limpo estilo Linear Light `#f8fafc` + esmeralda `#0d9488`), **Latte** (creme aconchegante `#f5efe6` + terracota `#d97706`).
- [x] **Modo Claro/Escuro Automático seguindo o dispositivo (`prefers-color-scheme`):**
  - Adicionar `state.ui.themeMode`: `'manual'` | `'auto'`.
  - No modo `'auto'`, o usuário escolhe separadamente `themeDarkId` (tema para quando o celular está no Escuro) e `themeLightId` (tema para quando o celular está no Claro).
  - Ouvir `window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', ...)` para trocar instantaneamente em tempo real!
- [x] **Novo Criador de Tema Personalizado (`openCustomThemeCreatorModal`):**
  - Mini-preview interativo dentro do próprio modal (mini card, botão primário, badge, texto) atualizado em tempo real.
  - Abas/seções limpas: **Paletas Prontas (1 clique)**, **Cor de Destaque (grade expandida + hex/picker)**, **Fundo & Superfícies (Claro/Escuro + temperatura)**, **Contraste & Borda**.
  - Permitir **Editar** temas customizados já criados (além de criar/excluir).

### Etapa 06 — Sons Gratuitos Reais (Open Source / CC0) + Upload de Efeitos + Músicas Reais
- [x] **Motor de Sons Híbrido (`sound.js`) com IndexedDB (`hollowos_sfx_v1`):**
  - Criar biblioteca curada de **packs de som reais gratuitos / open-source (CC0 / Web Audio de alta fidelidade acústica + amostras CC0 gratuitas pré-mapeadas com cache e fallback instantâneo zero-latência)** — ex: *Orgânico (Madeira & Gota)*, *Cristal (Sinos & Vidro)*, *Mecânico (Click Tátil Real)*, *Lo-fi Soft*, *Silencioso*.
  - **Personalização por evento:** permitir escolher ou **enviar arquivo próprio (`.mp3`, `.wav`, `.ogg`, `.m4a`)** para cada evento (`click`, `check`, `water`, `pop`, `complete`, `alarm`, `calm`), com botão de testar e restaurar padrão por evento!
- [x] **Músicas & Ambientes Open Source / Gratuitos (`musicPlayer.js`):**
  - Adicionar catálogo de **faixas & streams gratuitos open-source / CC0 / Internet Archive / SomaFM / rádios livres** (ex: Groove Salad, Drone Zone, Lo-fi Chill CC0, Chuva real, Floresta, Cafeteria) além dos ambientes offline e do upload local de MP3/OGG/FLAC já existente, com interface bem mais limpa para gerenciar suas músicas.

### Etapa 07 — Personalidade & Redesign: Hoje & Rotinas (Painel de Comando + Seletor em Destaque)
- [x] **Seletor de Rotinas com Destaque Forte:**
  - Substituir pílulas apagadas por **cards/chips de turno com personalidade** (`.routine-card-tab`), mostrando ícone do turno (Manhã/Tarde/Foco/Noite), progresso individual (`3/5` + mini barra na base), destaque marcante no turno ativo (borda lateral/superior acesa + contraste elevado) e badge de concluída.
- [x] **Identidade visual de Hoje (Structured + Things 3):**
  - Cabeçalho editorial de saudação com data por extenso + anel/score diário compacto + ritmo de linha do tempo nas tarefas da rotina (indicador vertical conectando passos com duração destacada à direita).
  - Ação direta no card de Hoje para abrir o Briefing ou iniciar o turno atual em 1 toque.

### Etapa 08 — Personalidade & Redesign: Dieta (Fluxo Claro, Sem Se Perder!)
- [x] **Simplificar e clarificar totalmente a navegação da Dieta:**
  - Reduzir confusão entre "Cardápio", "Receitas" e "Semana":
    1. **Hoje** — Painel nutricional Yazio limpo + 4 refeições do dia (tocar na refeição abre o **Seletor Visual de Pratos** direto com suas opções + receitas prontas, sem precisar navegar em 3 abas!).
    2. **Pratos** (unificando de forma clara *Meus Pratos* + *Explorar Receitas* com busca única, filtro por refeição `Café / Almoço / Lanche` e botão `+ Criar prato` claro — aposentando o jargão confuso "Combos" na UI!).
    3. **Semana** — Planejamento limpo dia-a-dia (seletor horizontal de dia `Seg Ter Qua Qui Sex Sáb Dom` no mobile em vez de 7 colunas minúsculas espremidas!).
    4. **Compras** — Checklist estilo Apple Reminders por corredor + extras.
  - Identidade visual culinária (destaque quente de calorias/proteína, badges de tempo de preparo e acesso direto ao Modo Cozinha).

### Etapa 09 — Personalidade & Redesign: Treino & Corpo/Mente (Banco de Exercícios Claro)
- [x] **Identidade atlética própria (Hevy + Nike Training):**
  - Diferenciar visualmente do restante do app: cabeçalho de treino com métricas de volume (exercícios, séries totais, descanso ativo em destaque numérico forte).
  - **Separar claramente "Meus Treinos" vs "Biblioteca de Exercícios":**
    - Transformar o catálogo inline apertado em um **Bottom Sheet / Modal de Biblioteca de Exercícios** espaçoso, agrupado por grupo muscular com busca instantânea, filtro por ambiente (`Academia / Casa / Praça`), preview de GIF em 1 toque e botão `+ Adicionar ao treino` claro!
  - **Semana de Treino mobile-friendly:** lista vertical limpa de `Seg` a `Dom` (em vez de 7 colunas minúsculas no celular) com badge do treino de cada dia.
  - **Mente & Alongar:** cards calmos e visuais com duração destacada e 1 toque para iniciar sessão imersiva.

### Etapa 10 — Personalidade & Redesign: Estudos (Estúdio de Foco — Forest / Notion)
- [x] **Identidade própria de Estúdio:**
  - Hero de foco com seletor rápido de ritmo (`15m Sprint` | `25m Pomodoro` | `50m Deep` | `Livre`) em 1 toque antes de clicar em `Focar`, mais barra visual de progresso da matéria atual.
  - **Semana de Estudos mobile-friendly:** lista limpa de dias (`Seg`–`Dom`) no mobile em vez de 7 colunas espremidas.
  - **Trilhas / Cursos:** cards limpos com barra de progresso integrada na base de cada curso e destaque para próxima aula pendente.

### Etapa 11 — Personalidade & Redesign: Projetos & Inbox (Quadro Tático — Linear / Things 3)
- [x] **Identidade técnica estilo Linear:**
  - Indicadores visuais de status (pontos coloridos de status: Ativo, Planejando, Pausado, Concluído), prioridade destacada com precisão e contagem limpa por etapa.
  - Melhorar captura no Inbox com seleção rápida de tag em chips sem precisar abrir modal, e botão "Focar nesta tarefa" (lança timer direto da tarefa do projeto/inbox!).

### Etapa 12 — Personalidade & Redesign: Cadernos (Editorial de Papel — Bear / iA Writer)
- [x] **Identidade editorial/escrita:**
  - Tipografia mais respirada para notas (título com peso editorial, preview confortável, zero trackers/mapas de 30 dias!).
  - Botão discreto "Escrever em Foco (10m)" para sessão de escrita livre integrada ao modo foco, contagem de palavras no leitor e filtro visual elegante por caderno com cor lateral sutil.

### Etapa 13 — Personalidade & Redesign: Notícias (Jornal / Briefing Diário — Artifact / Morning Brew)
- [x] **Identidade jornalística/editorial:**
  - Cabeçalho de edição do dia (data editorial, clima compacto integrado, tempo estimado de leitura ex: `~3 min de leitura`).
  - Destaque para **Manchete Principal (Lead Story)** no topo seguida por lista limpa escaneável com fonte, categoria e tempo relativo.
  - Botão **"Ler em Modo Foco"** (abre o Briefing dentro da sessão guiada) e atalho **"Encaixar na Rotina"** (coloca o Briefing na rotina da Manhã em 1 toque!).

### Etapa 14 — Personalidade & Redesign: Vida (Revista / Cinema / Bobby) + Revisão Final QA
- [x] **Identidade distinta dentro de Vida:**
  - **Estantes:** galeria estilo Letterboxd/Sofa com destaque "Assistindo / Lendo agora" no topo e grade limpa abaixo.
  - **Finanças:** cabeçalho estilo Bobby com barra visual de impacto mensal das assinaturas + lista minimalista com valor tabular.
  - **Reflexão & Eventos:** cartão editorial para a pergunta do dia + lista de eventos com contagem regressiva (`em 3 dias`, `amanhã`, `hoje`).
  - **Cuidados:** agrupamento calmo estilo Apple Reminders com resumo de pendências no topo.
- [x] **Revisão Final Geral (QA):**
  - Checar `node --check` em todos os arquivos JS/MJS.
  - Checar zero `alert`/`confirm`/`prompt`, zero trackers em `diario.js`, `sw.js` atualizado com todos os novos arquivos (`touchFx.js`, etc.) e cache bumped.
  - Marcar todas as etapas `[x]` neste arquivo e apresentar relatório final detalhado ao usuário.
