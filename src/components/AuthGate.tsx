import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { StoreProvider } from '../store/store';
import { SupabaseRepository } from '../services/repository';
import { SessionProvider } from '../auth/session';
import { TelegramProvider } from '../telegram/TelegramContext';
import { LoginPage } from '../pages/LoginPage';
import { Logo } from './Brand';
import { Spinner } from './ui';

export const INTENT_KEY = 'orvyn.intent';

/** Authentification Supabase (Google) — mécanisme inchangé ; seule la présentation est refaite. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
      setError(null);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const repository = useMemo(
    () => session ? new SupabaseRepository(supabase, session.user.id) : null,
    [session?.user.id],
  );

  const signIn = async (intent?: 'telegram') => {
    setBusy(true);
    setError(null);
    try { if (intent) sessionStorage.setItem(INTENT_KEY, intent); } catch { /* ignoré */ }
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (authError) {
      setError(authError.message);
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="splash">
        <Logo size={44} />
        <Spinner size={22} />
        <p>Vérification de la session sécurisée…</p>
      </div>
    );
  }

  if (!session || !repository) return <LoginPage busy={busy} error={error} onSignIn={signIn} />;

  return (
    <SessionProvider value={session}>
      <StoreProvider key={session.user.id} repository={repository}>
        <TelegramProvider key={session.user.id}>{children}</TelegramProvider>
      </StoreProvider>
    </SessionProvider>
  );
}
