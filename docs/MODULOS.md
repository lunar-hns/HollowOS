# Módulos da Vida: contrato

Uma seção = **uma página só**, com tudo do assunto nela. O que é "de hoje" cai sozinho na tela inicial.

## Jeito do app (vale mais que qualquer função)

1. **Sem sub-abas, sem tutorial, sem tela de boas-vindas, sem parágrafo explicativo.** Seção vazia = uma linha curta e um botão.
2. A página abre com **o que importa agora** (hoje / este mês / próximo). O resto vem abaixo em blocos `<details class="vida-details">` fechados, com um resumo útil no título ("Garantias · 2 vencem este mês").
3. Tocar num item abre para editar; `+ Coisa` cria; apagar fica dentro do formulário e tem **desfazer**. Sem ícones de lixeira/lápis por linha.
4. Formulários curtos: 1 campo obrigatório; o que for opcional diz "(opcional)" e vai por último.
5. **Nunca pedir a mesma informação duas vezes.** Se outro módulo tem o dado, leia de lá e leve para lá com um link.
6. Textos em português do Brasil, simples, sem jargão, sem travessão, sem emoji, sem bronca nem culpa ("Faltam 2", nunca "Você falhou").
7. Nada de campo de URL de imagem: foto vem do aparelho (`compressImageFileToDataUrl`, máx. ~900 px).
8. Funciona sem internet. Nada de serviço externo novo, biblioteca nova, número de documento ou senha.

## O objeto do módulo (`www/js/modules/mod/<id>.js`)

```js
export const casaModule = {
  id: 'casa', label: 'Casa', ico: 'home',     // confira se o ícone existe em js/icons.js
  render: (render) => '<section class="panel">…</section>',  // comece com renderVidaHeader('casa', { pencil: false })
  status: () => ({ text: '2 de 4 hoje', badge: 0 }),          // texto do botão (até ~22 letras); badge só para atraso real
  today: (iso) => [{ id, title, sub, ico, done, part, open }],
  toggle: (id, iso) => {},                    // marca/desmarca o item `id` de today(); não chame saveState nem render
  agenda: (iso, days) => [{ id, date, time, title, amount, remind }],
  actions: { 'casa-add': (el, render) => {} },   // cliques em data-action
  changes: { 'casa-foto': (el, render) => {} }   // eventos change em data-action
};
```

- **`today`** alimenta a tela inicial e os 100% do dia. Traga **no máximo 3 itens**, agrupados: "Skincare da noite" com `sub: '1/4'`, `part: 0.25`, `open: true` (o toque abre a página), nunca 4 linhas. `open: false` = o toque marca na hora via `toggle`. Item feito continua na lista com `done: true`. Opcionais: `tab: '03'` leva a outra aba em vez da Vida, `late: true` sobe o item, `time: 'HH:MM'` ordena. Só entra o que a pessoa **cadastrou ou ligou** e é mesmo de hoje; dados vazios = lista vazia.
- **`agenda`**: tudo que tem data. `remind: true` avisa na véspera e no dia; `kind: 'conta'` obedece ao interruptor de Contas. Atrasado pode vir com data passada só se ainda exige ação.
- Nomes de ação começam com o id do módulo (`casa-…`). O roteador chama `actions[act](el, render)`.
- `render` precisa ser rápido e puro: **não altera o estado**.

## Dados

- `modView(id, DEFAULTS)` para ler; `modData(id, DEFAULTS)` para alterar, depois `saveState()` e `render()`. Tudo mora em `state.mods[id]` e já entra em backup, sync e exportação.
- Contas (datas, somas, filtros) em `www/js/services/models/<id>.js`, funções puras que recebem dados e a data de hoje: são elas que os testes de unidade cobrem.
- Data = texto `AAAA-MM-DD`; mês = `AAAA-MM`. Use `todayISO`, `addDays`, `daysBetween`, `nextYearly`, `shiftMonth`. Nunca `new Date('AAAA-MM-DD')` sem `T12:00:00`.
- Todo texto da pessoa passa por `esc()` no HTML. Links por `safeHref`, imagens por `safeImageUrl`.

## Peças prontas

- `modules/formKit.js`: `field, input, select, val, num, byId, openForm, removeWithUndo, addBtn, empty`. O padrão de uso está em `modules/vidaGestao.js` (veja `openGoalForm`, listas e gastos).
- `modules/vidaShell.js`: `renderVidaHeader(id, { pencil: false })`.
- `services/lifeModel.js` (datas e dinheiro), `services/swipe.js` (`renderSwipeRow`), `services/sound.js` (`playSfx('click'|'check'|'uncheck'|'pop')`), `services/permissions.js` (`haptic('light'|'success'|'warning')`), `ui.js` (`openModal, closeModal, confirmModal, openActionSheet`).
- Classes: `panel card col row between grid-2 list-stack label small tiny muted dim mono bold primary amber badge done-pill chk prog>i hub-grid hub-tile hub-tile-ico hub-tile-body hub-tile-title hub-tile-sub vida-details empty-state-box trunc-1 btn btn-sm btn-xs btn-primary btn-ghost btn-icon mb-2 mb-3 mt-2 mt-3`. Leia as definições antes de criar uma nova.
- CSS próprio vai na seção do módulo em `www/css/modules/7-modulos.css`, só com variáveis do tema (`--accent --accent-fg --accent-soft --text --muted --dim --surface-1/2/3 --border-default --warn --danger --radius-md`). Classes com o prefixo do módulo.
- Alvo de toque de pelo menos 40 px; botão só de ícone tem `aria-label`; estado de marcar tem `aria-pressed`; cabe em 360 px sem rolagem lateral.
