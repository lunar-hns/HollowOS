# Padrões Obrigatórios de Engenharia — HollowOS

Regras enxutas sempre ativas (`always_on`) para este repositório. Guias extensos de arquitetura, UI ou segurança devem ir em `.agents/rules/*.md` com frontmatter YAML (`trigger: glob` ou `trigger: model_decision`).

## 1. Leitura e Escopo Antes de Editar
- Sempre leia integralmente os arquivos que serão modificados e seus testes correspondentes antes de propor ou aplicar edições.
- Nunca altere migrações de estado/banco de dados, assinaturas públicas, permissões nativas ou arquivos fora do escopo pedido sem confirmação explícita.
- Antes de remover código ou seletores CSS, verifique referências em `www/`, `scripts/` e `tests/` (unitários e E2E).

## 2. Verificação de APIs e Dependências
- Antes de usar qualquer biblioteca, plugin Capacitor ou API externa, confira a versão exata em `package.json` (e, quando necessário, o código instalado em `node_modules/` ou a documentação atual) para evitar métodos descontinuados ou incompatíveis.
- No **Capacitor 8 (Android)**: plugins Java locais em `android-src/` não são descobertos automaticamente — sempre registre com `registerPlugin(...)` em `MainActivity.onCreate()` **antes** de `super.onCreate(savedInstanceState)`.
- Ao adicionar ou remover arquivos em `www/js/`, `www/css/` ou `www/fonts/`, atualize `APP_SHELL` em `www/sw.js` (exigido por `scripts/check.mjs`).
- Ao usar ícones via `icon('nome', tamanho)`, confirme antes que a chave existe em `www/js/icons.js`.

## 3. Disciplina de Encerramento (Obrigatório)
Antes de declarar uma tarefa concluída:
1. Execute `git status` e `git diff` para revisar se não há alterações acidentais, arquivos sobrando ou código morto.
2. Rode a validação completa relevante após a última edição:
   - `npm run lint`
   - `npm run check`
   - `npm test` (e os testes E2E afetados, ou monitore o CI até ficar verde)
3. Para correções de bug, entrada de dados, autenticação/sync ou novas regras de negócio, adicione pelo menos um teste cobrindo o caso de borda ou vetor de falha.
4. Nunca afirme que testes passaram sem executá-los de fato após a última edição.

## 4. Invariantes do Projeto
- **Contraste WCAG AA**: respeite os 13 temas (escuros, claros e personalizados). Nunca fixe texto escuro sobre `var(--accent)` no modo claro; use `var(--accent-fg)` ou pares com contraste garantido.
- **Releases limpas (sem commit gêmeo)**: use `npm version patch --no-git-tag-version && npm run version:sync`, faça **1 commit único** com todas as mudanças + versão sincronizada, crie a tag anotada (`git tag -a vX.Y.Z -m "vX.Y.Z"`) e envie juntos (`git push origin main vX.Y.Z`).
- **Google Play AAB vs GitHub APK**: `REQUEST_INSTALL_PACKAGES` entra no APK do GitHub e é removida via `--strip-install-packages` antes do `bundleRelease`.
