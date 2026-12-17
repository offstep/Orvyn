import { useEffect, useState } from 'react';
import { LuBell, LuChartColumn, LuTrendingUp, LuHistory } from 'react-icons/lu';
import { EmptyState, Modal, ModalHeader, ToastProvider, useToast } from './components/ui';
import { AddAccountModal, ConfirmDeleteModal } from './components/AccountModals';
import { LogRow } from './components/LogRow';
import { TelegramConnectModal } from './components/TelegramConnectModal';
import { Logo } from './components/Brand';
import { Sidebar, Topbar, MobileNav, MoreSheet } from './shell/Shell';
import { ROUTES, useRoute } from './shell/routes';
import { Overview } from './pages/Overview';
import { ExplorePage } from './pages/Explore';
import { ComingSoon } from './pages/ComingSoon';
import { AccountPage } from './pages/Account';
import { SettingsPage } from './pages/Settings';
import { HelpPage } from './pages/Help';
import { ConnectPage } from './pages/ConnectPage';
import { SearchScreen } from './screens/Search';
import { AccountsScreen } from './screens/Accounts';
import { JournalScreen } from './screens/Journal';
import { ResourcesPage } from './pages/Resources';
import { GroupsPage } from './pages/Groups';
import { Dossier } from './investigation/Dossier';
import { useStore } from './store/store';
import { useTelegram } from './telegram/TelegramContext';
import { PrefsProvider } from './store/prefsContext';
import { INTENT_KEY } from './components/AuthGate';
import type { TgAccount } from './types';

export default function App() {
  return (
    <PrefsProvider>
      <ToastProvider>
        <Root />
      </ToastProvider>
    </PrefsProvider>
  );
}

const readIntent = () => { try { return sessionStorage.getItem(INTENT_KEY) === 'telegram'; } catch { return false; } };
const clearIntent = () => { try { sessionStorage.removeItem(INTENT_KEY); } catch { /* ignoré */ } };

/** Étape « Connecter Telegram » après une connexion lancée depuis le bouton Telegram ; sinon, espace de travail direct. */
function Root() {
  const tg = useTelegram();
  const [intent, setIntent] = useState(readIntent);
  useEffect(() => { if (tg.state === 'connected' && intent) { clearIntent(); setIntent(false); } }, [tg.state, intent]);

  if (tg.state === 'checking' && intent) {
    return <div className="splash"><Logo size={44} /><p>Préparation de votre espace…</p></div>;
  }
  if (intent && tg.state === 'disconnected') {
    return <ConnectPage onSkip={() => { clearIntent(); setIntent(false); }} />;
  }
  return <Workspace />;
}

function Workspace() {
  const { db, removeAccount } = useStore();
  const toast = useToast();
  const [route, go] = useRoute();
  const [adding, setAdding] = useState(false);
  const [dossierId, setDossierId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<TgAccount | null>(null);
  const [panel, setPanel] = useState<'alerts' | 'telegram' | 'menu' | null>(null);

  const alerts = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil');
  const open = (id: string) => setDossierId(id);
  const connect = () => setPanel('telegram');
  const title = ROUTES.find((r) => r.id === route)?.label ?? '';

  return (
    <div className="workspace">
      <Sidebar route={route} onGo={go} onTelegram={() => (route === 'account' ? connect() : go('account'))} />
      <div className="main-col">
        <Topbar title={title} unread={alerts.length} onMenu={() => setPanel('menu')} onBell={() => setPanel('alerts')} onTelegram={() => go('account')} onSettings={() => go('settings')} />
        <main className="page" key={route}>
          {route === 'overview' && <Overview go={go} openDossier={open} />}
          {route === 'accounts' && <AccountsScreen onAdd={() => setAdding(true)} onOpen={open} onDelete={setDeleting} />}
          {route === 'explore' && <ExplorePage go={go} openDossier={open} />}
          {route === 'search' && <SearchScreen />}
          {route === 'activity' && <JournalScreen onOpen={open} />}\n          {route === 'resources' && <ResourcesPage />}
          {route === 'groups' && <GroupsPage />}
          {route === 'analyses' && <ComingSoon eyebrow="Analyse" title="Analyses" subtitle="Interpréter les informations publiques disponibles, avec un niveau de confiance explicite." Icon={LuChartColumn} items={['Synthèses par groupe et par collection', 'Comparaison de statistiques agrégées', 'Niveaux de confiance et sources citées']} note="En attendant, chaque dossier contient déjà un onglet « 05 Analyse »." />}
          {route === 'trends' && <ComingSoon eyebrow="Analyse" title="Tendances" subtitle="Voir comment l’activité publique évolue dans le temps." Icon={LuTrendingUp} items={['Évolution du rythme de publication', 'Sujets et liens les plus cités publiquement', 'Périodes d’activité et de silence observées']} />}
          {route === 'history' && <ComingSoon eyebrow="Analyse" title="Historique" subtitle="Retrouver vos recherches, consultations et exports passés." Icon={LuHistory} items={['Journal de vos consultations', 'Historique des collectes publiques', 'Exports et rapports générés']} note="Le journal des observations est déjà disponible dans « Activité »." />}
          {route === 'account' && <AccountPage go={go} onConnect={connect} />}
          {route === 'settings' && <SettingsPage />}
          {route === 'help' && <HelpPage />}
        </main>
      </div>
      <MobileNav route={route} onGo={go} onMore={() => setPanel('menu')} />

      {panel === 'menu' && <MoreSheet route={route} onGo={go} onClose={() => setPanel(null)} />}
      {adding && <AddAccountModal onClose={() => setAdding(false)} onCreated={(a) => open(a.id)} />}
      {dossierId && <Dossier accountId={dossierId} onClose={() => setDossierId(null)} />}
      {deleting && <ConfirmDeleteModal account={deleting} onClose={() => setDeleting(null)} onConfirm={() => { removeAccount(deleting.id); if (dossierId === deleting.id) setDossierId(null); toast(`@${deleting.username} supprimé`); }} />}
      {panel === 'alerts' && (
        <Modal onClose={() => setPanel(null)} label="Alertes">
          <ModalHeader title="Alertes" subtitle="Changements de profil et événements importants" />
          <div className="list-card plain">
            {alerts.length === 0 ? <EmptyState icon={LuBell} title="Aucune alerte" text="Vous serez averti des changements de profil public ici." /> :
              alerts.map((l) => <LogRow key={l.id} entry={l} onOpen={l.accountId && db.accounts.some((a) => a.id === l.accountId) ? () => { setPanel(null); open(l.accountId!); } : undefined} />)}
          </div>
        </Modal>
      )}
      {panel === 'telegram' && <TelegramConnectModal onClose={() => setPanel(null)} />}
    </div>
  );
}
