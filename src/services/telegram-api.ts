import { supabase } from '../lib/supabase';

/**
 * Client de l'API Telegram (FastAPI/Railway) — logique INCHANGÉE par rapport à la version précédente :
 * mêmes endpoints, même en-tête Authorization (jeton Supabase), mêmes messages d'erreur.
 */
export const API_URL = import.meta.env.VITE_TELEGRAM_API_URL || 'https://orvyn-telegram-api-production.up.railway.app';

export type Group = { id: string; title: string; username: string | null; kind: 'group' | 'channel' };
export type DeliveryInfo = {
  delivery_channel?: string;
  delivery_type?: string;
  next_delivery_channel?: string | null;
  next_delivery_type?: string | null;
  delivery_timeout_seconds?: number | null;
  code_length?: number | null;
};

export const deliveryLabels: Record<string, string> = {
  telegram_app: 'votre application Telegram (sur un appareil déjà connecté)',
  sms: 'SMS',
  phone_call: 'appel téléphonique',
  flash_call: 'appel de vérification automatique',
  missed_call: 'appel manqué de vérification',
  fragment_sms: 'SMS via Fragment',
  firebase_sms: 'SMS de vérification',
  sms_word: 'SMS contenant un mot de vérification',
  sms_phrase: 'SMS contenant une phrase de vérification',
  unknown: 'un canal que l’interface ne peut pas identifier',
};

export class TelegramApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); this.name = 'TelegramApiError'; }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Votre session ORVYN a expiré. Reconnectez-vous.');
  let response: Response;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  try {
    response = await fetch(API_URL + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + data.session.access_token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('Le serveur Telegram met trop de temps à répondre. Réessaie dans un instant.');
    throw new Error('Le serveur Telegram est momentanément injoignable. Vérifie ta connexion puis réessaie.');
  } finally {
    window.clearTimeout(timeout);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new TelegramApiError(response.status, payload.detail || 'Une erreur est survenue.');
  return payload as T;
}
