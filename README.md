# HollowOS — Kit Android (PWA + APK Capacitor 8)

Este pacote transforma o seu **`hollow_os_v26.html`** em um aplicativo Android instalavel no celular, com icone **Hollow Neon Star**, modo tela cheia offline e compatibilidade com `localStorage` e **Drive Sync**.

---

## Passo 0 (obrigatorio em qualquer caminho)

1. No Canvas da conversa, baixe o arquivo **`hollow_os_v26.html`**.
2. Renomeie para **`index.html`** e substitua o arquivo `www/index.html` deste kit.
3. Abra **`SNIPPET_PWA.html`** e cole:
   - O **Bloco 1** dentro do `<head>` do seu `www/index.html`.
   - O **Bloco 2** logo antes do `</body>` do seu `www/index.html`.

---

## Caminho A — Mais rapido (Hostinger + `hollowns.com` -> PWA ou APK pelo PWABuilder)

Como voce ja usa **Hostinger** com o dominio **`hollowns.com`**:

1. Crie uma pasta/subdominio no painel da Hostinger, por exemplo **`https://os.hollowns.com`** (ou `https://hollowns.com/os/`) com **SSL (HTTPS) ativo**.
2. Envie **todo o conteudo de dentro da pasta `www/`** (`index.html`, `manifest.json`, `sw.js` e a pasta `icons/`) para essa pasta.
3. **Instalar como PWA direto (2 min):** Abra `https://os.hollowns.com` no Chrome do Android -> menu `⋮` -> **Instalar app** / **Adicionar a tela inicial**. Ele abre em tela cheia sem barra de endereco, funciona offline e atualiza sozinho toda vez que voce trocar o `index.html`!
4. **Ou baixar um `.apk` de verdade (3 min):** Acesse [https://www.pwabuilder.com](https://www.pwabuilder.com), cole a URL `https://os.hollowns.com`, clique em **Package for stores -> Android** e baixe o `.zip` contendo o **`.apk`** de teste (alvo Android 16 / API 36), o `.aab` (caso queira publicar na Play Store) e a chave de assinatura.

---

## Caminho B — Gerar `.apk` 100% standalone na nuvem (GitHub Actions, sem Android Studio)

Use este caminho se preferir um APK que carrega o HTML direto de dentro do celular (sem depender de servidor):

1. Crie um repositorio no [GitHub](https://github.com/new) (pode ser privado ou publico).
2. Envie todos os arquivos e pastas deste kit (incluindo a pasta oculta **`.github/workflows/build-android-apk.yml`** e a pasta **`www/`** ja com seu `index.html`).
3. No GitHub, va na aba **Actions** -> selecione **Build HollowOS Android APK** -> clique em **Run workflow** (ou espere terminar o push inicial).
4. Quando ficar verde, clique na execucao concluida e baixe o arquivo **`HollowOS-debug-apk`** em **Artifacts**.
5. Extraia o `.zip`, envie o **`app-debug.apk`** para o celular e toque para instalar.
   - *Nota:* O Android/Play Protect vai avisar que o app e de desenvolvedor desconhecido — isso e normal para APKs proprios. Toque em **Instalar mesmo assim**.

---

## Caminho C — Compilar localmente no PC (Android Studio)

Pre-requisitos (Capacitor 8): **Node.js 22+**, **Java JDK 21** e **Android Studio**.

```bash
npm install
npx cap add android
cp -r android-res/* android/app/src/main/res/
npx cap sync android
npx cap open android
```

No Android Studio: **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.

---

## Dicas importantes de uso no Android

- **Seus dados atuais (`localStorage`):** O app instalado tem um armazenamento separado do Chrome. Antes de migrar, use **Drive Sync -> Exportar `.json`** no navegador e importe dentro do app Android.
- **Google Drive OAuth:** Se configurar seu *Client ID* OAuth no Drive Sync, lembre-se de adicionar a origem autorizada correspondente (`https://os.hollowns.com` no PWA ou `https://localhost` no APK Capacitor, pois `androidScheme: "https"`).
- **Camera / Diarios OCR:** Como o app usa `https://`, o upload de foto ou captura pela camera funciona dentro do WebView do Android.
