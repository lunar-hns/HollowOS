# HollowOS — Mapa do Código

PWA em **HTML + CSS + JavaScript puro (ES Modules)**, sem framework nem etapa de build, empacotado para Android com **Capacitor 8**. Tudo fica no aparelho; o Google Drive (`appDataFolder`) é opcional.

## Onde ficam os dados

| O quê | Onde | Observação |
|---|---|---|
| Estado do app (rotinas, dieta, cadernos…) | `localStorage` → `hollowos_v30_state` | Imagens grandes viram `hmedia:<chave>` ao gravar |
| Imagens grandes (wallpaper, avatar, capas) | IndexedDB `hollowos_media_v1` | `services/mediaStore.js` |
| Fotos e áudios dos Cadernos | IndexedDB `hollowos_diary_media_v1` | `services/diaryMedia.js` |
| Cópias de segurança automáticas (até 10) | IndexedDB `hollowos_snapshots_v1` | `services/localBackup.js` |
| Registro de erros (últimos 60) | `localStorage` → `hollowos_error_log_v1` | `services/logger.js` |
| Backup na nuvem | Drive `appDataFolder` | `hollowos_v3_sync.json`, `…_prev.json` (versão substituída), `hollowos_media_<id>` (anexos) |

Segredos (`driveClientId` e a antiga `geminiApiKey`, hoje sem uso) **nunca** saem do aparelho: não vão para o Drive nem para backups exportados. A conta Google ligada (`driveAccount`) também fica só no aparelho e sobrevive a importar/resetar.

Login com Google: `services/googleAuth.js` (nativo no Android via `@capgo/capacitor-social-login`, Google Identity Services na web), com o ID do app em `js/config.js`. Configuração no Google Cloud: [GOOGLE_LOGIN.md](GOOGLE_LOGIN.md).

## Regras que o código garante

- **Nada é sobrescrito em silêncio.** Estado ilegível na abertura → gravação bloqueada até guardar uma cópia. Baixar do Drive, importar, resetar ou restaurar → cópia local antes.
- **Sync em três vias.** `dataUpdatedAt` só muda com edição real (navegação e virada do dia não contam); `syncMeta` guarda a base da última sincronização. Só um lado mudou → aplica; os dois → pergunta. Auto-sync nunca sobrescreve outro aparelho.
- **Virada do dia** acontece também com o app aberto (relógio e volta ao app).
- **Lembretes no Android** são alarmes do sistema para 7 dias (funcionam com o app fechado); o de hoje é pulado se já foi feito.

## Estrutura

```text
www/
├── index.html, manifest.json
├── sw.js                  # Service worker: núcleo pré-cacheado; músicas em cache persistente sob demanda
├── fonts/                 # fonts.css + woff2 auto-hospedados (OFL) e fontes da marca
├── css/                   # tokens.css, layout.css, modules/1…8-*.css e motion.css por último (carregados em ordem; a cascata depende dela)
└── js/
    ├── app.js             # Entrada: render, navegação, delegação global de eventos, boot
    ├── state.js           # Estado único, migrações, persistência, imagens fora do localStorage, rollover, payloads de sync/export
    ├── defaultState.js    # Estado inicial
    ├── version.js         # Gerado a partir do package.json (scripts/sync-version.mjs)
    ├── ui.js, utils.js, icons.js
    ├── services/
    │   ├── drive.js           # Google Drive: sync em três vias, sync silencioso ao abrir/voltar, conflito, anexos dos Cadernos
    │   ├── googleAuth.js      # Login com Google (Android nativo / web)
    │   ├── settings.js        # Tela de Configurações (Perfil, Aparência, Som, Alertas, Sync, Sobre)
    │   ├── localBackup.js     # Cópias de segurança automáticas
    │   ├── backupPreview.js   # Valida e compara um backup antes de importar
    │   ├── mediaStore.js      # Imagens grandes no IndexedDB
    │   ├── diaryMedia.js      # Anexos dos Cadernos no IndexedDB
    │   ├── logger.js          # logError() + captura de erros não tratados
    │   ├── notifications.js   # Notificações e lembretes agendados (LocalNotifications)
    │   ├── permissions.js     # Permissões Android/Web e ponte nativa
    │   ├── session.js, sessionBuilders.js, timer.js, kitchen.js   # Sessões guiadas e timers
    │   ├── audioManager.js, musicPlayer.js, sound.js              # Efeitos e música
    │   ├── themes.js, wallpaper.js, swipe.js, rowSwipeNav.js, motion.js (troca de tela), touchFx.js (feedback de toque)
    │   ├── news.js (notícias por RSS), places.js (lugares, OpenStreetMap), lifeModel.js (agenda e contas de datas), weather.js, trackers.js
    │   └── exercisePool.js, exerciseDemos.js, sync.js
    ├── morph.js            # Reconciliação de DOM: render() altera só o que mudou (exceto Treino e Cadernos)
    └── modules/            # Uma tela por arquivo: rotina, saude, noticias, dieta, estudos, treino, mente, diario, projetos, vida, contato, revisao (revisão semanal), dados (estatísticas e sequências), rotinaModais, dietaPlanner (Hoje, Semana e Pratos da dieta), vidaShell (cabeçalho e botões da Vida), vidaGestao (Agenda, Metas, Listas, Documentos), formKit (formulários), mod/ (um arquivo por seção da Vida, veja MODULOS.md)
```

## Desenvolvimento

```bash
npm install                 # Capacitor, ESLint e Playwright
npm run serve               # servidor local da pasta www/
npm run lint                # ESLint (lint:fix corrige o que der)
npm run check               # sintaxe, imports nomeados, cache offline e versão
npm test                    # testes de unidade (node:test, sem navegador)
npx playwright install chromium && npm run test:e2e   # testes no Chromium
```

- **Arquivo novo em `www/js`?** Adicione-o à lista `APP_SHELL` do `sw.js` — o `npm run check` acusa se esquecer.
- **Erro esperado que não deve interromper o app?** `catch (err) { logError('arquivo.js:linha', err); }` — nunca `catch {}` vazio. Os erros aparecem em *Configurações › Sobre › Registro de erros*.
- **Lançar versão:** `npm version patch && git push --follow-tags` (ver README).

## Histórico

Planos e auditorias anteriores ficam em [`docs/archive/`](archive/).

## Dieta

- `services/foodDb.js`: cerca de 115 alimentos com valores por 100 g (aproximações das tabelas TACO e USDA), benefícios e corredor do mercado.
- `services/dishCatalog.js`: 10 categorias e cerca de 100 pratos, com ingredientes em gramas, ml ou unidades.
- `services/dietModel.js`: funções puras (nutrição por porção, etiquetas, benefícios, plano da semana, lista de compras). Testadas em `tests/unit/diet.test.mjs`.
- Plano: `state.diet.plan[dia] = { free, slots: { [slotKey]: { dishId, portion } | { free: true } } }`. O antigo `weekPlan` é migrado na carga e mantido só por compatibilidade.
- Porção efetiva = porção da refeição × `state.diet.portionScale`. A lista de compras multiplica por `state.diet.household`.

## Vida

- Cada seção nova é um módulo registrado em `modules/mod/index.js`, com o contrato em [MODULOS.md](MODULOS.md). Dados em `state.mods[id]`; contas puras em `services/models/`.
- `services/dayPlan.js` monta a lista única do dia (`dayItems`) e o percentual (`scoreOf`). O resultado fica em `tracker.history[data].dayScore`, que não conta como edição para o sync.
- A tela inicial é uma grade de botões em grupos (`VIDA_GROUPS` em `vidaShell.js`; `VIDA_ALIASES` leva os nomes antigos às páginas novas); cada seção tem a seta de voltar. Não há barra de sub-abas.
- `services/lifeModel.js`: funções puras. `buildAgenda()` junta eventos, aniversários, documentos, prazos de metas e contas; `buildDateReminders()` gera os avisos de véspera e do dia.
- `services/news.js`: cada categoria tem portais fixos e, de reserva, a busca do Bing Notícias. Notícia sem data ou com mais de 7 dias é descartada, porque há feeds abandonados que continuam no ar.
- Imagens vêm sempre do aparelho; o app não pede URL de imagem.
- Bem-estar: `services/wellness.js` (contas puras, inclusive `suggestNow()` do cartão Agora) e `modules/bemestar.js`. Registros em `state.vida.wellness[data]`.

## Imagens e sons próprios

- `www/assets/exercises/`: fotos de início e fim dos 62 exercícios do catálogo, do [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (domínio público, Unlicense). Exercício novo no catálogo precisa das duas fotos `<fdbId>-0.webp` e `-1.webp`.
- GIF contínuo: ExerciseDB v1, só online. A versão gratuita pede atribuição e é para uso não comercial.
- `www/assets/covers/`: capas das músicas, geradas por `node scripts/build-covers.mjs`.
- `www/assets/audio/sfx/`: sons de toque gerados por `python3 scripts/build-sounds.py` (graves, curtos e baixos). `task_complete` e `timer_finish` são os originais.

## Tela inicial e cores
- `services/areas.js` liga cada item do dia e cada seção a uma das 8 áreas; seção nova precisa entrar lá (`tests/unit/areas.test.mjs` cobra).
- `modules/preencher.js` tem a lista `STEPS`: uma pergunta por seção, que grava no mesmo formato do formulário da seção.
- Cores por assunto: `data-tone` em `css/modules/8-telas.css`, misturadas ao destaque do tema conforme `state.ui.tones`.
- `services/dishArt.js` desenha os pratos em SVG a partir dos ingredientes.
