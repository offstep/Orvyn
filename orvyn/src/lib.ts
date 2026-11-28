import type { CaseStatus, Reliability, TgAccount } from './types';

export const UNAVAILABLE = 'Indisponible';

/** Accepte "@user", "user", "t.me/user", "https://t.me/user" — renvoie le username ou null. */
export function parseUsername(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const m = v.match(/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:s\/)?@?([A-Za-z][A-Za-z0-9_]{3,31})\/?(?:[?#].*)?$/i);
  const name = m ? m[1] : v.replace(/^@/, '');
  return /^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(name) ? name : null;
}

export const profileUrl = (username: string) => `https://t.me/${username}`;

export function formatDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return UNAVAILABLE;
  const date = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  if (!withTime) return date;
  return `${date} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `il y a ${d} j`;
  return formatDate(iso);
}

export const STATUS_LABEL: Record<CaseStatus, string> = {
  ouvert: 'Ouvert',
  en_cours: 'En cours',
  en_attente: 'En attente',
  clos: 'Clos',
};

export const RELIABILITY_LABEL: Record<Reliability, string> = {
  high: 'Fiabilité élevée',
  medium: 'Fiabilité moyenne',
  low: 'Fiabilité faible',
  unverified: 'Non vérifié',
};

export const RELIABILITY_LEVEL: Record<Reliability, number> = { high: 3, medium: 2, low: 1, unverified: 0 };

export const initialOf = (a: Pick<TgAccount, 'displayName' | 'username'>) =>
  (a.displayName || a.username).charAt(0).toUpperCase();

export const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

export const caseNumber = (n: number, year = new Date().getFullYear()) => `ORV-${year}-${String(n).padStart(4, '0')}`;

/** Fréquence de publication calculée UNIQUEMENT à partir des publications observées. */
export function postingFrequency(posts: { at: string }[]): string | null {
  if (posts.length < 2) return null;
  const times = posts.map((p) => new Date(p.at).getTime()).sort((a, b) => a - b);
  const weeks = Math.max((times[times.length - 1] - times[0]) / (7 * 864e5), 1 / 7);
  return `${(posts.length / weeks).toFixed(1).replace('.', ',')} publication(s) / semaine`;
}

export function hourHistogram(posts: { at: string }[]): number[] {
  const h = new Array(24).fill(0);
  posts.forEach((p) => (h[new Date(p.at).getHours()] += 1));
  return h;
}
