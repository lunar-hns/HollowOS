# Login com Google (sincronização no Drive)

Configuração feita **uma vez**, por quem publica o app. Depois disso, quem usa o HollowOS só toca em
"Entrar com Google": não cola ID, não abre console, não pega chave.

O app usa só o escopo `drive.appdata`: uma pasta oculta do próprio app no Drive da pessoa. O HollowOS
não vê nenhum outro arquivo. O Google classifica esse escopo como **não sensível**: basta a verificação
básica da tela de consentimento, sem revisão de segurança e sem o aviso de "app não verificado".

## 1. Projeto e API

1. Em <https://console.cloud.google.com/>, crie um projeto (ex.: `HollowOS`).
2. Em **APIs e serviços › Biblioteca**, ative a **Google Drive API**.

## 2. Tela de consentimento (Google Auth Platform)

1. **Branding:** nome `HollowOS`, e-mail de suporte, logo, página inicial (`https://hollowns.com`),
   link da **política de privacidade** (obrigatório para publicar) e dos termos.
2. **Público:** Externo. Enquanto estiver em *Teste*, só as contas em **Usuários de teste** entram
   (até 100). Para liberar para todos, clique em **Publicar app** (vai para *Em produção*).
3. **Acesso a dados:** adicione o escopo `.../auth/drive.appdata`.

## 3. Credenciais (APIs e serviços › Credenciais › Criar ID do cliente OAuth)

### Cliente "Aplicativo da Web": vale para o site e é o ID que vai no código
- Origens JavaScript autorizadas: `https://hollowns.com` e, para testar localmente, a origem do servidor local (ex.: `http://localhost:8080`).
- Copie o ID (`….apps.googleusercontent.com`) e coloque em `www/js/config.js`:
  ```js
  export const GOOGLE_WEB_CLIENT_ID = '1234-abc.apps.googleusercontent.com';
  ```
  Esse ID não é segredo: ele vai junto em qualquer app publicado.

### Cliente "Android": um por chave de assinatura (não vai no código)
- Nome do pacote: `com.hollowns.hollowos`
- SHA-1 da chave que assina o APK. Com o mesmo `.jks` usado no secret `ANDROID_KEYSTORE_BASE64`:
  ```bash
  keytool -list -v -keystore hollowos-release.jks -alias SEU_ALIAS | grep SHA1
  ```
- **Play Store:** com a "Assinatura de apps do Google Play", o Google reassina o app com outra chave.
  Crie um segundo cliente Android com o SHA-1 que aparece em Play Console › Teste e lançamento ›
  Integridade do app › Assinatura de apps. Sem isso, o login funciona no APK do GitHub mas não no
  app baixado da loja.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "O login com Google não está liberado para esta versão do app" | `GOOGLE_WEB_CLIENT_ID` vazio, ou SHA-1/pacote do cliente Android não batem com o APK instalado |
| Funciona no APK do GitHub, falha no da Play Store | Falta o cliente Android com o SHA-1 da assinatura do Google Play |
| Só algumas contas conseguem entrar | App ainda em *Teste*: adicione a conta em Usuários de teste ou publique |
| Na web, "bloqueou a janela do Google" | Origem do site não cadastrada no cliente Web, ou pop-ups bloqueados |

No Android, o Logcat (filtro `GoogleProvider`) mostra o pacote, o SHA-1 e o ID usados na tentativa.
