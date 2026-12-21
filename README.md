# HollowOS v3.0

> Sistema operacional pessoal **offline-first** anti-TDAH com sincronização real via **Google Drive**, assistente **Gemini**, rotinas guiadas, dieta semanal inteligente, cursos por matérias, hobbies por constância, treino completo (Mente → Alongamento → Academia/Casa/Praça), diário com leitor completo, gestão de projetos com marcos e orçamento, planejador de eventos/presentes e estantes de mídias conectadas.

---

## Principais Recursos

- **Rotina, Saúde & Notícias:** rotinas com modo leve e sessão guiada, hidratação rápida, saúde, radar de manutenção, histórico semanal e **Briefing de Notícias com Gemini** por categorias e cidade.
- **Dieta & Preparo:** cardápio completo de 4 refeições (Café, Almoço, Lanche e Jantar), catálogo de opções e sugestões por IA, além do cálculo automático de **quanto comprar e preparar em lote** para a semana.
- **Estudos & Habilidades:** cursos organizados em **matérias com contagem de aulas e domínio automático**, links rápidos para pastas no Google Drive e **Hobbies & Habilidades** por constância semanal, sequência e horas acumuladas.
- **Treino Completo:** configurador interativo ao iniciar (*Mente* com Meditação, Hipnose, Respiração animada personalizável ou Livre com guias → *Alongamento* montado ou playlists → *Local*: **Academia, Casa ou Praça** com treinos PPL/UL pré-montados e demonstrações visuais/GIF/YouTube).
- **Diário & Notas:** modo leitura completo ao clicar na página, múltiplos cadernos, agrupamento por mês, tags, favoritos, busca instantânea e OCR de fotos via Gemini.
- **Projetos, Inbox & Banco de Ideias:** projetos estruturados com **etapas (marcos)**, micro-tarefas, destaque da próxima ação, quebra de etapas com IA, **orçamento/compras** e vínculo com o Inbox.
- **Vida (Eventos, Estantes & Finanças):**
  - **Eventos & Presentes:** planejador universal (encontros, amigos, família, presentes) com local/Google Maps, fotos, checklist de protagonista e recomendações com IA.
  - **Estantes & Mídias:** atalhos configuráveis para estantes externas, sincronização real com **AniList** / **MyAnimeList (Jikan)**, importação de CSV (Letterboxd/Goodreads) e estante unificada no app.
  - **Finanças & Controle:** assinaturas recorrentes e **Freio de Impulso** com contagem regressiva de 10s.
- **Sincronização Real com Google Drive:** OAuth via Google Identity Services + Drive API v3 (`appDataFolder`), com push, pull, smart sync e auto-sync, além de backup local `.json`.

## Como rodar localmente

Por usar ES Modules e Service Worker, abra via servidor HTTP local:

```bash
cd www
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000`.
