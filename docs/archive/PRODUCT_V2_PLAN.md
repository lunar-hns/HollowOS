# HollowOS — Plano de Reestruturação Mobile & Arquitetura de Hubs (V2)

Documento vivo de execução e auditoria. Cada etapa deve ser concluída, validada com `node --check` e verificada contra todos os itens antes de ser marcada `[x]`.

---

## Etapas Granulares

### Etapa 01 — Som de Finalizar Tarefa + Padrão Arredondado + Temas Genéricos para Novos Usuários
- [x] **Novo som de concluir tarefa (`sound.js`):** remover o `cartoon/pop.ogg` estridente e criar um som limpo, suave e prazeroso estilo Things 3 / iOS (dois harmônicos cristalinos de marimba/sino quente em 587Hz → 880Hz com envelope orgânico, tanto no pack padrão quanto fallback).
- [x] **Interface arredondada por padrão (`defaultState.js`, `index.html`, `themes.js`):** novos usuários começam com `geometry: 'rounded'` e tema genérico (`dark-default` / **Escuro**).
- [x] **Temas padrão mais universais e amigáveis (`themes.js`):**
  - Escuros: **Escuro** (`dark-default`), **Meia-Noite** (`midnight`), **Grafite** (`ember`), **Lavanda** (`amethyst`), **Rosa** (`rose-dark`).
  - Claros: **Claro** (`light-default`), **Papel** (`paper`), **Areia** (`latte`).
  - Manter fallback 100% compatível para todos os IDs antigos (`obsidian`, `hollowns-aqua`, `alabaster`, etc.).
- [x] **Personalização de Cores mobile-friendly (`themes.js`, `modules.css`):** swatches ≥ 44px em grade limpa de 4 colunas no mobile, inputs confortáveis e preview claro.

### Etapa 02 — Menu de Seleção Interno Seguindo o Tema do App (Adeus `<select>` nativo feio!)
- [x] **Motor de Picker Interno (`ui.js` + `modules.css`):**
  - Exportar `openSelectSheet({ title, options, selected, onSelect })` abrindo um Bottom Sheet bonito 100% estilizado com o tema/geometria/glass do HollowOS.
  - Adicionar **interceptador progressivo universal (`initThemedSelects()`)** em `ui.js` (chamado em `app.js`): qualquer `<select class="select">` no app (com fallback automático caso tenha `data-native-select="1"`) ganha visual limpo e ao ser clicado no mobile ou desktop abre automaticamente o Bottom Sheet temático do HollowOS, mantendo 100% compatibilidade com `el.value`, `change` e todos os handlers existentes sem quebrar uma única linha de lógica!

### Etapa 03 — Nova Aba "Mente" ao Lado de Treino & Dieta + Redesign Estilo Calm
- [x] **Navegação (`utils.js`, `app.js`, `layout.css`):**
  - Grupo **Corpo** passa a ter 3 módulos: **Treino (`04`)** · **Dieta (`02`)** · **Mente (`08`)**.
  - `.group-switcher` adapta automaticamente para 2 ou 3 colunas iguais (`repeat(auto-fit, minmax(0, 1fr))`).
- [x] **Módulo dedicado `www/js/modules/mente.js` (registrado no `sw.js`):**
  - **Remover as meditações guiadas pré-prontas** da tela principal.
  - **Carrossel horizontal de Esferas Translúcidas estilo Calm (`scroll-snap`):**
    - 1ª esfera: **Meditação Livre** (inicia cronômetro/sessão livre imersiva com a atmosfera escolhida!).
    - Demais esferas: cada padrão de respiração (`Box Breathing`, `4-7-8`, `Suspiro`, etc.) com esfera translúcida colorida, ritmo exibido (`4·4·4·4`), swipe/arrasto suave entre esferas, indicador de pontinhos (dots) e botão `+` para criar nova respiração (e botão discreto de editar/excluir no sheet).
  - **Seletor de Atmosferas Personalizadas (Músicas & Áudios):**
    - Faixa de atmosferas direto na tela de Mente (*Silêncio*, *Chuva*, *Ruído Marrom*, *Pad Zen*, *Lo-fi*, *Groove Salad*, *Drone Zone*, *Deep Space* + **suas próprias músicas enviadas**) que inicia automaticamente ao começar a sessão de Meditação Livre ou Respiração!
  - **Botão "Vídeos & Guias" (substituindo "Opcional"):**
    - Em vez de bloco recolhível "Opcional", um botão/card limpo **"Sessões em Vídeo"** que abre uma sub-tela dedicada dentro do app com os vídeos salvos e botão `+ Adicionar vídeo` + `← Voltar`.

### Etapa 04 — Redesign de Treino: Hub de Cards Criáveis pelo Usuário (Sem Casa/Praça fixos)
- [x] **Migração segura de Modalidades (`treino.js` + `sessionBuilders.js`):**
  - Criar estrutura `state.workout.modalities` (array de cards livres, ex: `{ id, name, kind: 'strength' | 'stretch', icon, splits: [...] }`), migrando automaticamente `locations.academia` → card **Academia**, `stretching.routines` → card **Alongamentos**, e preservando quaisquer treinos customizados que o usuário já tenha em `casa`/`praca` se ele tiver editado/usado, sem poluir novos usuários com Casa/Praça vazios!
- [x] **Hub Limpo de Treino (Zero sub-abas "Hoje / Semana / Treinos / Mente / Alongar"!):**
  - Tela inicial de Treino = **Hub**:
    - Bloco do **Treino de Hoje** (se houver agendado/selecionado) com botão `Iniciar` e métricas rápidas.
    - **Grade de Cards de Modalidades** (*Academia*, *Alongamentos*, + qualquer modalidade que o usuário criar: *Corrida*, *Calistenia*, *Boxe*, etc.) + botão `+ Nova Modalidade`.
    - Botão rápido para **Biblioteca de Exercícios** e **Ordem da Sessão**.
  - Ao tocar em um card (ex: *Academia* ou *Alongamentos*), abre a **tela interna daquela modalidade** com cabeçalho `← Voltar`, lista limpa de treinos/divisões e exercícios mobile-friendly (com swipe e Biblioteca espaçosa!).

### Etapa 05 — Redesign de Dieta como Hub Limpo (Sem Menus Dentro de Menus e Sem Aba Semana)
- [x] **Remover sub-abas empilhadas de Dieta (incluindo "Semana"):**
  - Tela inicial de Dieta = **Hub**:
    - Resumo de Macros minimalista (Yazio) + Refeições de Hoje (4 linhas limpas com check e troca em 1 toque).
    - **Grid de Atalhos do Hub** (botões visuais limpos): `Pratos & Receitas`, `Lista de Compras`, `Modo Cozinha`, `Gerar Dieta`.
  - Clicar em `Pratos & Receitas` ou `Lista de Compras` abre a sub-tela limpa com `← Voltar` (sem empilhar 5 sub-abas no topo!).

### Etapa 06 — Rotinas Completas (Tela Interna + Configuração por Dia da Semana num Só Lugar) + "Tarefas" + Sino Opt-in
- [x] **Remover a aba `Semana` espalhada em Hoje, Estudos, Treino e Dieta:**
  - Em Hoje (`app.js`), manter apenas `Hoje · Notícias · Dados`.
  - Em Estudos (`estudos.js`), transformar em **Hub limpo** (Foco de Hoje + Cards de `Cursos`, `Hobbies`, `Extras` com `← Voltar`, sem aba `Semana`).
- [x] **Abrir uma Rotina (`routine-open-hub`) — Tudo da Rotina em Um Só Lugar:**
  - Clicar no título/botão de configurar da rotina ativa abre uma **tela/visão interna completa da Rotina** (`← Voltar`) com:
    - Seletor de dia da semana (`Todos | Seg | Ter | Qua | Qui | Sex | Sáb | Dom`) mostrando e permitindo configurar **como aquela rotina age em cada dia da semana** (quais passos rodam naquele dia, qual treino/estudo/prato entra naquele dia, horário de lembrete, ordem `↑/↓`, adicionar tarefa/sessão).
- [x] **Renomear "Fora da Rotina" → "Tarefas"** em `rotina.js`.
- [x] **Botão de Sino (`🔔` Rastreamento Opt-in) em Projetos e Estantes (`projetos.js`, `vida.js`, `rotina.js`):**
  - Adicionar botão de sino (`bell`) em cada **Projeto** (`project.tracked`) e cada item da **Estante** (`media.tracked`).
  - Somente Projetos e itens da Estante com o **sino ativado** aparecem na seção **Tarefas** da tela **Hoje** (antes apareciam todos automaticamente!).

### Etapa 07 — Hubs Limpos em Projetos & Vida + Auditoria Final Completa
- [x] **Projetos & Vida como Hubs limpos:** reduzir sensação de menus dentro de menus deixando o acesso às sub-áreas fluido e consistente no mobile.
- [x] **Atualizar `www/sw.js`** (registrar `./js/modules/mente.js`, bump `CACHE_NAME` para `hollowos-shell-v30`).
- [x] **QA Final:** `node --check` em todos os arquivos JS/MJS, verificar zero diálogos nativos, zero arquivos faltando no `sw.js`, marcar todos os `[x]` neste documento.
