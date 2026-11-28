import { useState } from 'react';
import { LuShieldCheck, LuBell, LuLogOut, LuSend } from 'react-icons/lu';
import { BottomNav, EmptyState, Header, Modal, ModalHeader, ToastProvider, useToast, type Screen } from './components/ui';
import { AddAccountModal, ConfirmDeleteModal } from './components/AccountModals';
import { Dashboard, LogRow } from './screens/Dashboard';
import { AccountsScreen } from './screens/Accounts';
import { CasesScreen } from './screens/Cases';
import { JournalScreen } from './screens/Journal';
import { Dossier } from './investigation/Dossier';
import { useStore } from './store/store';
import { supabase } from './lib/supabase';
import type { TgAccount } from './types';

export default function App() {
  return <ToastProvider><Shell /></ToastProvider>;
}

function Shell() {
  const { db, removeAccount } = useStore();
  const toast = useToast();
  const [screen, setScreen] = useState<Screen>('home');
  const [adding, setAdding] = useState(false);
  const [dossierId, setDossierId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TgAccount | null>(null);
  const [panel, setPanel] = useState<'alerts' | 'session' | 'telegram' | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const alerts = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil');
  const open = (id: string) => setDossierId(id);

  const signOut = async () => {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    setSigningOut(false);
    if (error) toast('Déconnexion impossible : ' + error.message);
  };

  return (
    <div className="app">
      <Header unread={alerts.length} onBell={() => setPanel('alerts')} onUser={() => setPanel('session')} />
      <main className="content" key={screen}>
        {screen === 'home' && <Dashboard go={setScreen} openDossier={open} />}
        {screen === 'accounts' && <AccountsScreen onAdd={() => setAdding(true)} onOpen={open} onDelete={setDeleting} />}
        {screen === 'cases' && <CasesScreen onOpen={open} onAdd={() => setAdding(true)} />}
        {screen === 'journal' && <JournalScreen onOpen={open} />}
      </main>
      <BottomNav screen={screen} onChange={setScreen} />
      {adding && <AddAccountModal onClose={() => setAdding(false)} onCreated={(a) => open(a.id)} />}
      {dossierId && <Dossier accountId={dossierId} onClose={() => setDossierId(null)} />}
      {deleting && <ConfirmDeleteModal account={deleting} onClose={() => setDeleting(null)} onConfirm={() => {
        removeAccount(deleting.id);
        if (dossierId === deleting.id) setDossierId(null);
        toast(`@${deleting.username} supprimé`);
      }} />}
      {panel === 'alerts' && (
        <Modal onClose={() => setPanel(null)} label="Alertes">
          <ModalHeader title="Alertes" subtitle="Changements de profil et événements importants" />
          <div className="list-card plain">
            {alerts.length === 0 ? <EmptyState icon={LuBell} title="Aucune alerte" text="Vous serez averti des changements de profil public ici." /> :
              alerts.map((l) => <LogRow key={l.id} entry={l} onOpen={l.accountId && db.accounts.some((a) => a.id === l.accountId) ? () => { setPanel(null); open(l.accountId!); } : undefined} />)}
          </div>
        </Modal>
      )}
      {panel === 'session' && (
        <Modal onClose={() => setPanel(null)} label="Compte">
          <ModalHeader title="Mon compte" subtitle="Session ORVYN sécurisée" />
          <p className="note"><LuShieldCheck size={16} /> Votre espace et vos dossiers sont synchronisés avec Supabase. La collecte actuelle concerne uniquement les sources publiques Telegram.</p>
          <div className="modal-actions">
            <button className="btn secondary wide" onClick={() => setPanel('telegram')}><LuSend size={17} /> Ajouter mon compte Telegram</button>
            <button className="btn danger wide" disabled={signingOut} onClick={signOut}><LuLogOut size={17} /> {signingOut ? 'Déconnexion…' : 'Se déconnecter'}</button>
          </div>
        </Modal>
      )}
      {panel === 'telegram' && (
        <Modal onClose={() => setPanel(null)} label="Ajouter mon compte Telegram">
          <ModalHeader title="Ajouter mon compte Telegram" subtitle="Connexion personnelle sécurisée" />
          <p className="note">La connexion prévue utilise votre compte Telegram personnel (MTProto), et non un bot. Elle permettra de sélectionner les groupes auxquels vous avez déjà accès.</p>
          <p className="note">Le service sécurisé qui gère le code de connexion et la session chiffrée n’est pas encore déployé. Cette étape n’est donc pas activée : ne saisissez et ne partagez aucun code Telegram ici.</p>
          <div className="modal-actions">
            <button className="btn primary wide" onClick={() => setPanel('session')}>Compris</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
