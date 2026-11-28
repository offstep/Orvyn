import { useEffect, useState } from 'react';
import { LuShieldCheck, LuRefreshCw, LuBell } from 'react-icons/lu';
import { BottomNav, EmptyState, Header, Modal, ModalHeader, ToastProvider, useToast, type Screen } from './components/ui';
import { AddAccountModal, ConfirmDeleteModal } from './components/AccountModals';
import { Dashboard, LogRow } from './screens/Dashboard';
import { AccountsScreen } from './screens/Accounts';
import { CasesScreen } from './screens/Cases';
import { JournalScreen } from './screens/Journal';
import { SearchScreen } from './screens/Search';
import { supabase } from './lib/supabase';
import { Dossier } from './investigation/Dossier';
import { useStore } from './store/store';
import type { TgAccount } from './types';

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { let active = true; supabase.auth.getSession().then(({ data }) => { if (!active) return; setSession(data.session); setLoading(false); }); const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s)); return () => { active = false; data.subscription.unsubscribe(); }; }, []);
  if (loading) return <div className="auth-screen"><div className="auth-card"><div className="logo">ORVYN</div><p>Initialisation de l'espace sécurisé…</p></div></div>;
  if (!session?.user) return <div className="auth-screen"><div className="auth-card"><div className="logo">ORVYN</div><div className="eyebrow">TELEGRAM INTELLIGENCE</div><h1>Voir les signaux.<br/><em>Comprendre le contexte.</em></h1><p>Accédez à votre espace d'observation des sources publiques.</p><button className="btn primary" onClick={() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname } })}>Continuer avec Google</button><div className="note"><LuShieldCheck size={16}/> Sources publiques uniquement.</div></div></div>;
  return <ToastProvider><Shell /></ToastProvider>;
}

function Shell() {
  const { db, removeAccount, resetDemo } = useStore();
  const toast = useToast();
  const [screen, setScreen] = useState<Screen>('home');
  const [adding, setAdding] = useState(false);
  const [dossierId, setDossierId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TgAccount | null>(null);
  const [panel, setPanel] = useState<'alerts' | 'session' | null>(null);

  const alerts = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil');
  const open = (id: string) => setDossierId(id);

  return (
    <div className="app">
      <Header unread={alerts.length} onBell={() => setPanel('alerts')} onUser={() => setPanel('session')} />
      <main className="content" key={screen}>
        {screen === 'home' && <Dashboard go={setScreen} openDossier={open} />}
        {screen === 'accounts' && <AccountsScreen onAdd={() => setAdding(true)} onOpen={open} onDelete={setDeleting} />}
        {screen === 'cases' && <CasesScreen onOpen={open} onAdd={() => setAdding(true)} />}
        {screen === 'journal' && <JournalScreen onOpen={open} />}
        {screen === 'search' && <SearchScreen />}
      </main>
      <BottomNav screen={screen} onChange={setScreen} />

      {adding && <AddAccountModal onClose={() => setAdding(false)} onCreated={(a) => open(a.id)} />}
      {dossierId && <Dossier accountId={dossierId} onClose={() => setDossierId(null)} />}
      {deleting && (
        <ConfirmDeleteModal
          account={deleting}
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            removeAccount(deleting.id);
            if (dossierId === deleting.id) setDossierId(null);
            toast(`@${deleting.username} supprimé`);
          }}
        />
      )}
      {panel === 'alerts' && (
        <Modal onClose={() => setPanel(null)} label="Alertes">
          <ModalHeader title="Alertes" subtitle="Changements de profil et événements importants" />
          <div className="list-card plain">
            {alerts.length === 0 ? (
              <EmptyState icon={LuBell} title="Aucune alerte" text="Vous serez averti des changements de profil public ici." />
            ) : (
              alerts.map((l) => (
                <LogRow
                  key={l.id}
                  entry={l}
                  onOpen={l.accountId && db.accounts.some((a) => a.id === l.accountId) ? () => { setPanel(null); open(l.accountId!); } : undefined}
                />
              ))
            )}
          </div>
        </Modal>
      )}
      {panel === 'session' && (
        <Modal onClose={() => setPanel(null)} label="Session">
          <ModalHeader title="Session locale" subtitle="Prototype front-end ORVYN" />
          <p className="note"><LuShieldCheck size={16} /> Authentification Google active via Supabase. Les données d'investigation locales restent dans ce navigateur tant que le stockage distant n'est pas branché.</p>
          <p className="note">ORVYN ne consulte que des informations publiques Telegram. Messages privés, connexions et statuts masqués sont hors de portée et ne sont jamais simulés.</p>
          <div className="modal-actions"><button className="btn ghost" onClick={async () => { await supabase.auth.signOut(); setPanel(null); }}>Se déconnecter</button>
            <button
              className="btn ghost"
              onClick={async () => {
                await resetDemo();
                setPanel(null);
                setDossierId(null);
                toast('Données de démonstration réinitialisées');
              }}
            >
              <LuRefreshCw size={16} /> Réinitialiser la démo
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
