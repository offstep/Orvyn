import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { StoreProvider } from '../store/store';
import { SupabaseRepository } from '../services/repository';
import { Spinner } from './ui';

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

  const signIn = async () => {
    setBusy(true);
    setError(null);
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
    return <div className="auth-screen"><div className="auth-card card"><div className="auth-brand">ORVYN</div><Spinner size={24} /><p>Vérification de la session sécurisée…</p></div></div>;
  }

  if (!session || !repository) {
    return (
      <main className="auth-screen">
        <section className="auth-card card">
          <div className="auth-brand">ORVYN</div>
          <p className="auth-kicker">ESPACE D'INVESTIGATION</p>
          <h1>Votre espace, vos dossiers.</h1>
          <p className="auth-copy">Connectez-vous pour retrouver vos comptes Telegram publics, vos observations et vos dossiers depuis vos appareils.</p>
          <button className="btn primary big auth-button" onClick={signIn} disabled={busy}>
            {busy ? <Spinner /> : null} Continuer avec Google
          </button>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <p className="auth-foot">Accès privé · Données isolées par compte · Sources publiques uniquement</p>
        </section>
      </main>
    );
  }

  return <StoreProvider key={session.user.id} repository={repository}>{children}</StoreProvider>;
}