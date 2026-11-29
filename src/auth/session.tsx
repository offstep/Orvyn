import { createContext, useContext } from 'react';
import type { Session } from '@supabase/supabase-js';

const Ctx = createContext<Session | null>(null);
export const SessionProvider = Ctx.Provider;

/** Session Supabase courante (toujours définie à l'intérieur de <AuthGate>). */
export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession doit être utilisé dans <AuthGate>');
  return s;
}
