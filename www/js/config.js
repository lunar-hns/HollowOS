/**
 * Configuração do app definida por quem publica o HollowOS (não pelo usuário).
 *
 * GOOGLE_WEB_CLIENT_ID: ID OAuth do tipo "Aplicativo da Web" do projeto no Google Cloud.
 * Não é segredo: o Google identifica o app por ele, e ele vai junto em todo app publicado.
 * No Android, o login também exige um cliente "Android" com o pacote e o SHA-1 da chave de
 * assinatura, cadastrado só no Google Cloud (não entra aqui). Passo a passo: docs/GOOGLE_LOGIN.md.
 */
export const GOOGLE_WEB_CLIENT_ID = '';

/**
 * Doações via Pix (Configurações › Sobre). Sem chave, o cartão de apoio não aparece.
 * A doação não libera nada no app: é o que a política do Google Play permite fora do
 * sistema de pagamento dele. Se a revisão do Play reclamar, DONATIONS_ON_ANDROID = false
 * esconde o cartão só no app Android (o site continua mostrando).
 */
export const PIX_KEY = '';
export const PIX_NAME = 'HollowOS'; // nome de quem recebe, até 25 caracteres, sem acento
export const PIX_CITY = 'SAO PAULO'; // cidade de quem recebe, até 15 caracteres
export const DONATIONS_ON_ANDROID = true;
