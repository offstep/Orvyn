import { createContext, useContext, type ReactNode } from 'react';
import { usePrefs, type Prefs } from './prefs';

type Ctx = readonly [Prefs, (p: Partial<Prefs>) => void];
const C = createContext<Ctx | null>(null);
export function PrefsProvider({ children }: { children: ReactNode }) {
  const v = usePrefs();
  return <C.Provider value={v}>{children}</C.Provider>;
}
export function usePrefsCtx(): Ctx {
  const c = useContext(C);
  if (!c) throw new Error('PrefsProvider manquant');
  return c;
}
