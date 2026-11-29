import { useEffect, useState } from 'react';

/** Préférences d'affichage — locales à l'appareil. */
export interface Prefs { reduceMotion: boolean; compact: boolean }
const KEY = 'orvyn.prefs.v1';
const read = (): Prefs => { try { const r = localStorage.getItem(KEY); if (r) return { reduceMotion: false, compact: false, ...JSON.parse(r) }; } catch { /* ignoré */ } return { reduceMotion: false, compact: false }; };

export function applyPrefs(p: Prefs) {
  document.documentElement.dataset.reduceMotion = String(p.reduceMotion);
  document.documentElement.dataset.compact = String(p.compact);
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(read);
  useEffect(() => { applyPrefs(prefs); try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* ignoré */ } }, [prefs]);
  return [prefs, (patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch }))] as const;
}
