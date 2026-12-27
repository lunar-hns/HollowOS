<div align="center">

# HOLLOWOS `v7.3`

**Seu dia inteiro em uma tela.**

Rotinas, hábitos, tarefas, treino, dieta, estudos, projetos, casa, dinheiro, saúde e pessoas em um app só, feito para quem tem TDAH.
Funciona sem internet, sem conta e sem anúncios.

[![PWA](https://img.shields.io/badge/PWA-funciona%20offline-40eac4?style=flat-square)](#como-rodar-localmente)
[![Android](https://img.shields.io/badge/Android-APK-38bdf8?style=flat-square)](https://github.com/lunar-hns/HollowOS/releases)
[![Privacidade](https://img.shields.io/badge/Dados-ficam%20no%20aparelho-4ade80?style=flat-square)](#privacidade--segurança)

![Hoje, Vida, Dieta e Estudos](docs/telas.jpg)

</div>

---

## A ideia

Quem tem TDAH esquece o que não está à vista e trava quando a tela pede decisões demais. O HollowOS segue quatro regras:

- **Tudo que é de hoje aparece na tela inicial**, venha de onde vier: remédio, conta, treino, prova ou aniversário.
- **Uma página por assunto**, sem tutorial na cara.
- **Responder em toques.** Quase tudo tem sugestão ou modelo pronto, e o que você apaga dá para desfazer.
- **Sem culpa.** Dia ruim tem o modo Lite, e o que não deu passa para amanhã.

## O que tem dentro

### Hoje
- **8 áreas** com o progresso do dia: Rotinas, Hábitos, Tarefas, Corpo, Comida, Foco, Casa e Lazer. Tocar em uma mostra o que falta nela.
- **100% só com tudo feito.** Tocar no círculo mostra o que falta e resolve ali mesmo.
- **Agora:** uma sugestão por vez do que fazer.
- **Rotinas guiadas** passo a passo, com hora prevista de término e o botão **Travei** para quando empacar.
- **Tarefa em uma frase:** "dentista sexta 15h" já entra com dia e hora.
- **Modo Lite:** enxuga o dia ao essencial quando a energia está baixa.
- **Preencher aos poucos:** uma pergunta por vez para montar o app num momento livre. "Não uso" esconde a seção.

### Corpo
- **Treino:** academia, casa e praça, planos prontos, carga registrada, descanso e evolução por exercício.
- **Dieta:** semana montada em um toque, 100 pratos com figura, troca rápida, lista de compras e Modo Cozinha com timers.
- **Mente:** respiração guiada, curta, de 5 ou de 10 minutos.

### Foco
- **Estudos:** Pomodoro, cursos com capa, provas com revisão dividida e cartões com repetição espaçada.
- **Projetos:** o próximo passo de cada um, com "Começar" ao lado, e uma Caixa para ideias soltas.

### Cadernos
Texto, foto e áudio, com busca em todos os cadernos.

### Vida
| Grupo | Seções |
|---|---|
| Planejar | Agenda, Eventos, Listas, Metas |
| Corpo | Saúde, Bem-estar, Autocuidado |
| Casa e dinheiro | Dinheiro, Casa, Pet, Documentos |
| Pessoas e lazer | Relações, Viagens, Biblioteca, Notícias |
| Você | Eu, Carreira, Conquistas, Dados |

A lupa acha seções, pessoas, contas, livros e projetos. Com o lápis, você esconde o que não usa.

### Do seu jeito
Temas prontos ou criados por você, cores por assunto que acompanham o tema, sons, músicas do aparelho, lembretes com horário e widget de rotina no Android.

---

## Privacidade & Segurança

- **100% Local-First:** o que você escreve fica no seu navegador ou aparelho, sem servidor próprio (`localStorage` + `IndexedDB`).
- **Backup & Sync opcionais:** exportação e importação em `.json`, com as fotos e os áudios dos Cadernos, ou sincronização com um toque em "Entrar com Google" (pasta privada `appDataFolder` do seu Drive), automática ao abrir o app e a cada alteração.
- **Higiene de URLs e Mídia:** validação estrita de links (`http/https`) e imagens (`safeImageUrl`) contra scripts embutidos e CSS injection.
- **Segredos ficam no aparelho:** a conta Google ligada não vai para o backup do Drive nem para os arquivos exportados.
- **Sem perda silenciosa:** antes de baixar do Drive, importar, resetar ou restaurar, uma cópia local é guardada em *Configurações › Backup › Cópias automáticas*. Em conflito de sincronização o app pergunta qual versão manter.

---

## Publicação

- **Google Play:** o CI gera o `.aab` assinado junto do APK. Ficha da loja, Segurança dos dados e imagens: [docs/play-store/FICHA.md](docs/play-store/FICHA.md) (`node scripts/play-screenshots.mjs` refaz as capturas).
- **Login com Google (Drive):** configuração única em [docs/GOOGLE_LOGIN.md](docs/GOOGLE_LOGIN.md).
- **Política de privacidade:** [www/privacidade.html](www/privacidade.html), também aberta no app em Configurações › Sobre.

## Como rodar localmente

Por usar ES Modules nativos e Service Worker, sirva a pasta `www/` via HTTP local:

```bash
npm install
npm run serve        # ou: cd www && python3 -m http.server 8000
```

### Testes

```bash
npm run lint                                    # ESLint
npm run check                                   # sintaxe, imports, cache offline e versão
npm test                                        # testes de unidade (sem navegador)
npx playwright install chromium && npm run test:e2e   # testes no Chromium
```

O CI roda tudo isso antes de compilar o APK. Mapa do código e regras de dados: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Build Android (APK)
O projeto usa **Capacitor 8**. O GitHub Actions compila a cada push na `main` (APK fica nos *artifacts*) e **publica uma Release só quando você cria uma tag `v*`**:

```bash
npm version patch      # 6.9.0 -> 6.9.1: atualiza package.json, www/ (rodapé, cache do SW) e cria a tag v6.9.1
git push --follow-tags # dispara o build assinado + GitHub Release
```

A versão tem **uma única fonte**: o `package.json`. `npm run version:sync` propaga para `www/js/version.js`, `www/index.html`, `www/sw.js` e (no CI) para `versionName`/`versionCode` do Android.

#### Assinatura do APK (necessário para atualizar sem desinstalar)
O Android só instala uma atualização por cima se ela for assinada com **a mesma chave**. Sem keystore o CI gera APK *debug*, assinado com uma chave nova a cada build — por isso ele não instala por cima do anterior.

1. Gere a chave uma única vez (guarde o arquivo e as senhas com cuidado — se perder, não dá mais para atualizar o app instalado):
   ```bash
   keytool -genkeypair -v -keystore hollowos-release.jks -alias hollowos \
     -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 hollowos-release.jks > keystore.b64
   ```
2. Em *GitHub › Settings › Secrets and variables › Actions*, crie:
   - `ANDROID_KEYSTORE_BASE64` — conteúdo de `keystore.b64`
   - `ANDROID_KEYSTORE_PASSWORD` — senha do keystore
   - `ANDROID_KEY_ALIAS` — `hollowos`
   - `ANDROID_KEY_PASSWORD` — senha da chave (se vazia, usa a do keystore)
3. **Migração única:** o primeiro APK assinado não instala por cima de um APK debug. Antes de desinstalar o antigo, faça *Configurações › Backup › Exportar* (ou sincronize com o Drive) e importe depois.

Local:
```bash
npm install
npm run cap:sync
```

---

## Contato & Autor

- **Site:** [hollowns.com](https://hollowns.com)
- **Email (Bugs & Sugestões):** `Luans.almeida@outlook.com`
- **Releases & APK:** [GitHub Releases](https://github.com/lunar-hns/HollowOS/releases)
