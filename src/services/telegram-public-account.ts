import { api } from './telegram-api';

export interface PublicAccountSnapshot {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  verified: boolean;
  scam: boolean;
  fake: boolean;
  bot: boolean;
  deleted: boolean;
  photo_available: boolean;
  photo_id: string | null;
  observed_at: string;
  profile_url: string;
}

export async function fetchPublicAccount(username: string) {
  const clean = username.trim().replace(/^@/, '');
  if (!/^[a-zA-Z0-9_]{5,32}$/.test(clean)) throw new Error('Username Telegram invalide.');
  return api<PublicAccountSnapshot>('/telegram/public-accounts/' + encodeURIComponent(clean));
}
