/**
 * Configuração do app definida por quem publica o HollowOS (não pelo usuário).
 *
 * GOOGLE_WEB_CLIENT_ID: ID OAuth do tipo "Aplicativo da Web" do projeto no Google Cloud.
 * Não é segredo: o Google identifica o app por ele, e ele vai junto em todo app publicado.
 * No Android, o login também exige um cliente "Android" com o pacote e o SHA-1 da chave de
 * assinatura, cadastrado só no Google Cloud (não entra aqui). Passo a passo: docs/GOOGLE_LOGIN.md.
 */
export const GOOGLE_WEB_CLIENT_ID = '';
