import { useState } from 'react';
import { supabase } from './lib/supabase';
import { LuShieldCheck, LuRefreshCw, LuBell } from 'react-icons/lu';
import { BottomNav, EmptyState, Header, Modal, ModalHeader, ToastProvider, useToast, type Screen } from './components/ui';
import { AddAccountModal, ConfirmDeleteModal } from './components/AccountModals';
import { Dashboard, LogRow } from './screens/Dashboard';
import { AccountsScreen } from './screens/Accounts';
import { CasesScreen } from './screens/Cases';
import { JournalScreen } from './screens/Journal';
import { SearchScreen } from './screens/Search';
import { Dossier } from './investigation/Dossier';
import { useStore } from './store/store';
import type { TgAccount } from './types';

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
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
          <ModalHeader title="Session sécurisée" subtitle="Espace ORVYN synchronisé avec Supabase" />
          <p className="note"><LuShieldCheck size={16} /> Vos dossiers et votre journal sont enregistrés dans votre espace Supabase privé et synchronisés avec votre compte.</p>
          <p className="note">ORVYN ne consulte que des informations publiques Telegram. Le collecteur automatique n’est pas encore activé ; aucune donnée privée ou activité cachée n’est récupérée.</p>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={async () => {
                await resetDemo();
                setPanel(null);
                setDossierId(null);
                toast('Espace rechargé depuis Supabase');
              }}
            >
              <LuRefreshCw size={16} /> Actualiser les données
            </button>
            <button className="btn ghost" onClick={async () => { await supabase.auth.signOut(); }}>Se déconnecter</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
