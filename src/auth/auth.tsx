import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export interface Session {
  mode: 'demo' | 'telegram';
  name: string;
  username: string | null;
  telegramId: string | null;
  photoUrl: string | null;
  /** true uniquement quand le hash Telegram a été vérifié par un serveur (Supabase Edge Function). */
  verified: boolean;
  at: string;
}

/** Données renvoyées par Telegram Login. */
export interface TelegramAuthData {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

const KEY = 'orvyn.session.v1';
export const TELEGRAM_BOT_ID: string = import.meta.env.VITE_TELEGRAM_BOT_ID ?? '';
export const telegramConfigured = /^\d+$/.test(TELEGRAM_BOT_ID);

declare global {
  interface Window {
    Telegram?: { Login?: { auth: (opts: { bot_id: number; request_access?: string | boolean; lang?: string }, cb: (d: TelegramAuthData | false) => void) => void } };
  }
}

function loadTelegramScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.Telegram?.Login) return resolve();
    const s = document.createElement('script');
    s.src = 'https://telegram.org/js/telegram-widget.js?22';
    s.async = true;
    s.onload = () => (window.Telegram?.Login ? resolve() : reject(new Error('Widget Telegram indisponible')));
    s.onerror = () => reject(new Error('Impossible de charger le script Telegram (réseau ou domaine bloqué).'));
    document.head.appendChild(s);
  });
}

/**
 * Contrat d'authentification. Pour la production :
 *  1. envoyer TelegramAuthData à une Edge Function Supabase ;
 *  2. y recalculer le hash : HMAC_SHA256(data_check_string, SHA256(BOT_TOKEN)) et vérifier auth_date (< 24 h) ;
 *  3. créer la session Supabase côté serveur. Le token du bot ne doit JAMAIS être dans ce front-end.
 */
export interface AuthApi {
  session: Session | null;
  loginDemo: () => void;
  loginWithTelegram: () => Promise<void>;
  logout: () => void;
}

function read(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
function write(s: Session | null) {
  try {
    s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);
  } catch {
    /* ignoré */
  }
}

const Ctx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(read);
  const set = (s: Session | null) => {
    write(s);
    setSession(s);
  };

  const loginDemo = useCallback(() => {
    set({ mode: 'demo', name: 'Analyste démo', username: null, telegramId: null, photoUrl: null, verified: false, at: new Date().toISOString() });
  }, []);

  const loginWithTelegram = useCallback(async () => {
    if (!telegramConfigured) throw new Error('NOT_CONFIGURED');
    await loadTelegramScript();
    const data = await new Promise<TelegramAuthData | false>((resolve) => window.Telegram!.Login!.auth({ bot_id: Number(TELEGRAM_BOT_ID), request_access: 'write', lang: 'fr' }, resolve));
    if (!data) throw new Error('CANCELLED');
    // ⚠ Prototype : le hash n'est PAS vérifié ici (impossible sans secret côté serveur).
    set({
      mode: 'telegram',
      name: [data.first_name, data.last_name].filter(Boolean).join(' ') || data.username || 'Utilisateur Telegram',
      username: data.username ?? null,
      telegramId: String(data.id),
      photoUrl: data.photo_url ?? null,
      verified: false,
      at: new Date().toISOString(),
    });
  }, []);

  const logout = useCallback(() => set(null), []);
  return <Ctx.Provider value={{ session, loginDemo, loginWithTelegram, logout }}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth doit être utilisé dans <AuthProvider>');
  return c;
}
