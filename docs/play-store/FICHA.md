# Publicação no Google Play

Tudo o que o Play Console pede, pronto para copiar. Imagens em `docs/play-store/imagens/`
(geradas por `node scripts/play-screenshots.mjs`).

## Antes de enviar

1. **Conta de desenvolvedor** no [Play Console](https://play.google.com/console) (taxa única de US$ 25).
   Contas pessoais novas precisam de um **teste fechado com pelo menos 12 testadores por 14 dias**
   antes de liberar a produção.
2. **AAB:** cada build do CI com a chave configurada gera `HollowOS-<versão>-play.aab` nos artifacts
   e na release do GitHub. É esse arquivo que vai para o Play Console (o APK continua para o GitHub).
3. **Assinatura de apps do Google Play:** aceite. A chave do GitHub (`ANDROID_KEYSTORE_BASE64`) vira a
   *chave de upload*; o Google assina o app final com a chave dele.
   Depois, copie o SHA-1 da "chave de assinatura do app" e crie um cliente OAuth Android com ele
   (ver [GOOGLE_LOGIN.md](../GOOGLE_LOGIN.md)), senão o login com Google não funciona no app da loja.
4. **Política de privacidade:** publique `www/privacidade.html` num endereço público fixo
   (ex.: `https://hollowns.com/privacidade`) e use esse link no Console e na tela de consentimento do Google.

## Ficha da loja (pt-BR)

**Nome do app** (máx. 30): `HollowOS: rotina e foco`

**Descrição curta** (máx. 80):
`Rotinas guiadas, dieta, treino e diário num só lugar. Sem conta e sem anúncios.`

**Descrição completa** (máx. 4.000):

```
HollowOS é o seu sistema pessoal para organizar o dia sem se perder: rotinas guiadas passo a passo, refeições da semana, treino, estudos, diário e projetos, tudo num só app, que funciona offline.

Feito para quem se distrai fácil (TDAH ou não): uma coisa de cada vez, com cronômetro, lembretes e o mínimo de toques.

ROTINAS GUIADAS
• Manhã, noite, estudo ou o que você quiser: cada passo com tempo e aviso para o próximo
• Lembretes de rotinas, remédios e água, mesmo com o app fechado
• Sequências e histórico para ver sua evolução

DIETA E PRATOS
• Catálogo com mais de 100 pratos em categorias: café, pratos, fit, massas, hambúrgueres, lanches, sopas, petiscos, doces e drinks
• Calorias e macros por porção, benefícios de cada prato e filtros como proteico, leve, low carb e vegano
• Monte a sua semana, ajuste a porção de cada refeição ou deixe uma refeição livre
• Lista de compras pronta a partir do plano, considerando quantas pessoas comem em casa
• Crie os seus pratos e use o modo cozinha passo a passo

TREINO E MENTE
• Treinos com cronômetro, alongamento e respiração guiada

ESTUDOS, DIÁRIO E PROJETOS
• Cursos e matérias aula por aula
• Cadernos coloridos com fotos e digitalização de páginas
• Projetos com etapas e progresso

VIDA
• Saúde, manutenção da casa, eventos e presentes, estantes de livros e filmes, finanças e autoconhecimento

SEUS DADOS SÃO SEUS
• Sem conta, sem anúncios e sem rastreamento
• Tudo fica no seu aparelho
• Sincronização opcional com o seu Google Drive, numa pasta privada do app
• Backup em arquivo quando quiser

Personalize com 8 temas, claro ou escuro, e escolha quais abas aparecem.
```

**Categoria:** Produtividade · **Tags sugeridas:** Produtividade, Saúde e fitness, Organização pessoal
**E-mail de contato:** Luans.almeida@outlook.com · **Site:** https://hollowns.com

## Conteúdo do app (questionários do Console)

| Seção | Resposta |
|---|---|
| Política de privacidade | URL pública de `privacidade.html` |
| Anúncios | Não contém anúncios |
| Acesso ao app | Todas as funções sem login (o login com Google é opcional, só para sincronizar) |
| Classificação etária (IARC) | Categoria "Utilitário/Produtividade"; sem violência, sexo, linguagem imprópria, drogas, jogos de azar; não compartilha localização com outros usuários; sem interação entre usuários. Resultado esperado: **Livre** |
| Público-alvo | 18+ (ou 13+). **Não** marque faixas infantis: isso ativa as regras da política Famílias |
| App de notícias | Não (as notícias são um recurso secundário, sem conteúdo próprio) |
| Saúde | Marque "apps de saúde e fitness"/"bem-estar": não é dispositivo médico, não faz diagnóstico |
| Doações (Pix em Configurações › Sobre) | Não libera nada no app e 100% vai para o desenvolvedor, como a política de pagamentos permite fora do faturamento do Play. Se a revisão questionar, `DONATIONS_ON_ANDROID = false` em `www/js/config.js` esconde o cartão só no Android |
| Alarmes exatos (SCHEDULE_EXACT_ALARM) | Lembretes de horário de remédios e rotinas definidos pelo usuário (função principal) |

## Segurança dos dados (Data safety)

O formulário pergunta sobre dados **transmitidos para fora do aparelho por você ou por terceiros**.
Dados que vão direto do aparelho para a conta Google da própria pessoa, a pedido dela, e serviços
consultados sem identificar o usuário, ficam como abaixo:

| Pergunta | Resposta |
|---|---|
| O app coleta ou compartilha algum dos tipos de dados exigidos? | **Sim** (por causa da localização aproximada enviada ao serviço de clima e do conteúdo enviado à IA, quando usados) |
| Todos os dados são criptografados em trânsito? | **Sim** (só HTTPS) |
| Os usuários podem pedir a exclusão dos dados? | **Sim** (Configurações › Sync › Apagar dados do Drive; Restaurar dados iniciais) |
| **Localização aproximada** | Coletada, não compartilhada · opcional · finalidade: funcionalidade do app (clima) · processada de forma efêmera |
| **Mensagens / conteúdo gerado pelo usuário** (pedidos à IA) | Coletado, não compartilhado · opcional · funcionalidade do app · efêmero |
| **Fotos** | Não coletadas (ficam no aparelho; no Drive, só na conta da própria pessoa) |
| **Informações pessoais (nome, e-mail)** | Não coletadas (usadas só no aparelho para mostrar a conta conectada) |
| **Saúde e fitness** | Não coletados (ficam no aparelho) |
| Identificadores, atividade no app, diagnósticos | Não coletados (sem análise, sem anúncios, sem relatórios de falha) |

> Se em algum momento entrar analytics, relatório de falhas ou login próprio, este formulário precisa ser revisto.

## Imagens

Artes finais em `docs/play-store/loja/`, geradas por `node scripts/store-assets.mjs` a partir de
`brand/` (o logo). Depois de mudar o logo ou as telas, rode de novo.

### Google Play Console (Presença na loja › Ficha principal)

| Item | Exigência do Play | Arquivo |
|---|---|---|
| Ícone do app | 512×512 PNG, até 1 MB | `loja/play-icone-512.png` |
| Gráfico de destaque | 1024×500 PNG/JPG sem transparência | `loja/play-destaque-1024x500.png` |
| Capturas do celular | 2 a 8, 9:16, 1080×1920 | `loja/play-captura-01.png` … `06.png` (nessa ordem) |

O ícone é um quadrado cheio, sem cantos arredondados: o próprio Play aplica a máscara.
As capturas cruas, sem título, continuam em `imagens/` (`node scripts/play-screenshots.mjs`).

### Google Cloud (Google Auth Platform › Branding)

| Item | Exigência | Arquivo |
|---|---|---|
| Logo do app | quadrado 120×120 PNG/JPG, até 1 MB | `loja/oauth-logo-120.png` |

Ao enviar o logo, o Google pede verificação da marca (alguns dias). Sem logo, a tela de consentimento
funciona com o escopo `drive.appdata` sem essa espera; dá para enviar o logo depois.

### Logo para site e materiais

`loja/logo-horizontal-escuro.png`, `loja/logo-horizontal-transparente.png` (1600×480),
`loja/logo-marca.svg` (símbolo colorido) e `loja/logo-marca-mono.svg` (uma cor).
