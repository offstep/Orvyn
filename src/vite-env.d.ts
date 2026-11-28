/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** ID numérique du bot Telegram (la partie avant « : » du token BotFather). */
  readonly VITE_TELEGRAM_BOT_ID?: string;
}
