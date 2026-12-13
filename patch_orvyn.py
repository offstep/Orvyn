#!/usr/bin/env python3
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def p(rel):
    return ROOT / rel

def replace(rel, old, new):
    path = p(rel)
    text = path.read_text()
    if old not in text:
        raise SystemExit(f"Patch target not found: {rel}: {old[:100]!r}")
    path.write_text(text.replace(old, new, 1))

# Navigation: groups/channels are no longer product surfaces.
routes = """import { useCallback, useEffect, useState } from 'react';
import type { IconType } from 'react-icons';
import { LuLayoutDashboard, LuSearch, LuActivity, LuChartColumn, LuTrendingUp, LuHistory, LuUserRound, LuSettings, LuLifeBuoy, LuFolderOpen, LuMessageSquare, LuUsers, LuCreditCard, LuBot } from 'react-icons/lu';

export type RouteId = 'overview' | 'groups' | 'explore' | 'search' | 'collections' | 'favorites' | 'dossiers' | 'messages' | 'activity' | 'analyses' | 'trends' | 'history' | 'account' | 'usage' | 'settings' | 'help' | 'bots';

export interface RouteDef { id: RouteId; path: string; label: string; Icon: IconType; section: string; soon?: boolean }

export const ROUTES: RouteDef[] = [
  { id: 'overview', path: '/', label: 'Vue d’ensemble', Icon: LuLayoutDashboard, section: 'Espace' },
  { id: 'explore', path: '/explorer', label: 'Explorer un compte', Icon: LuSearch, section: 'Espace' },
  { id: 'search', path: '/recherche', label: 'Recherche', Icon: LuSearch, section: 'Espace' },
  { id: 'dossiers', path: '/comptes-suivis', label: 'Comptes suivis', Icon: LuFolderOpen, section: 'Suivi' },
  { id: 'messages', path: '/messages', label: 'Messages', Icon: LuMessageSquare, section: 'Suivi' },
  { id: 'groups', path: '/groupes', label: 'Groupes Telegram', Icon: LuUsers, section: 'Suivi' },
  { id: 'bots', path: '/bots', label: 'Bots Telegram', Icon: LuBot, section: 'Suivi' },
  { id: 'activity', path: '/activite', label: 'Activité', Icon: LuActivity, section: 'Analyse' },
  { id: 'analyses', path: '/analyses', label: 'Analyses', Icon: LuChartColumn, section: 'Analyse', soon: true },
  { id: 'trends', path: '/tendances', label: 'Tendances', Icon: LuTrendingUp, section: 'Analyse', soon: true },
  { id: 'history', path: '/historique', label: 'Historique', Icon: LuHistory, section: 'Analyse', soon: true },
  { id: 'account', path: '/compte', label: 'Mon compte', Icon: LuUserRound, section: 'Compte' },\n  { id: 'usage', path: '/utilisation', label: 'Utilisation et tarifs', Icon: LuCreditCard, section: 'Compte' },
  { id: 'settings', path: '/parametres', label: 'Paramètres', Icon: LuSettings, section: 'Compte' },
  { id: 'help', path: '/aide', label: 'Aide et assistance', Icon: LuLifeBuoy, section: 'Compte' },
];

export const MOBILE_TABS: RouteId[] = ['overview', 'dossiers', 'messages', 'bots'];

const byPath = (h: string): RouteId => {
  const m = /^#(\\/[a-z-]*)$/.exec(h);
  return ROUTES.find((r) => r.path === (m ? m[1] : '/'))?.id ?? 'overview';
};

export function useRoute() {
  const [route, setRoute] = useState<RouteId>(() => byPath(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(byPath(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((id: RouteId) => {
    const def = ROUTES.find((r) => r.id === id)!;
    if (window.location.hash !== '#' + def.path) window.location.hash = def.path;
    else setRoute(id);
    window.scrollTo({ top: 0 });
  }, []);
  return [route, go] as const;
}
"""
p("src/shell/routes.ts").write_text(routes)

# App: add global Messages screen and make the overview account-centric.
replace("src/App.tsx",
        "import { JournalScreen } from './screens/Journal';",
        "import { JournalScreen } from './screens/Journal';\nimport { MessagesScreen } from './screens/Messages';\nimport { UsageScreen } from './screens/Usage';")
replace("src/App.tsx",
        "{route === 'dossiers' && <AccountsScreen onAdd={() => setAdding(true)} onOpen={open} onDelete={setDeleting} />}",
        "{route === 'dossiers' && <AccountsScreen onAdd={() => setAdding(true)} onOpen={open} onDelete={setDeleting} />}\n          {route === 'messages' && <MessagesScreen />}\n          {route === 'usage' && <UsageScreen />}")
replace("src/App.tsx",
        "{route === 'overview' && <Overview go={go} openDossier={open} onConnect={connect} openGroup={setGroup} />}",
        "{route === 'overview' && <Overview go={go} openDossier={open} onConnect={connect} />}")
replace("src/App.tsx",
        "import type { Group } from './services/telegram-api';\n",
        "")
replace("src/App.tsx",
        "import { GroupSheet } from './components/GroupSheet';\n",
        "")
replace("src/App.tsx",
        "  const [group, setGroup] = useState<Group | null>(null);\n",
        "")
replace('src/App.tsx',
        "{route === 'collections' && <CollectionsPage openGroup={setGroup} />}",
        "{route === 'collections' && <div />}")
replace('src/App.tsx',
        "{route === 'favorites' && <FavoritesPage openGroup={setGroup} onConnect={connect} />}",
        "{route === 'favorites' && <div />}")

replace("src/App.tsx",
        "      {group && <GroupSheet group={group} onClose={() => setGroup(null)} onOpenDossier={open} />}\n",
        "")
# Group UI is intentionally not rendered in the personal-account product.

groups_page = """import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LuUsers, LuRefreshCw, LuSearch, LuMessageSquare, LuLock, LuRadioTower, LuHistory } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { EmptyState, Spinner } from '../components/ui';
import { api } from '../services/telegram-api';

type TelegramGroup = { id: string; title: string; username: string | null; kind: 'group'; participants_count: number | null; unread_count: number };
type GroupMessage = { id: string; date: string | null; text: string; sender_id: string | null; sender: string | null };

export function GroupCard({ g, onOpen, onFav, ...props }: { g: any; onOpen?: () => void; onFav?: () => void; [key: string]: any }) {
  return <button className="group-card" onClick={onOpen}>
    <span className="group-card-icon"><LuUsers size={20}/></span>
    <span className="group-card-copy"><strong>{g.title || g.name || 'Groupe Telegram'}</strong><small>{g.username ? '@' + g.username : 'Groupe privé'}</small><span className="group-kind">Groupe</span></span>
    <LuRadioTower size={16}/>
  </button>;
}

export function GroupsPage(_props: { onConnect?: () => void; onOpenDossier?: (id: string) => void } = {}) {
  const [groups, setGroups] = useState<TelegramGroup[]>([]);
  const [selected, setSelected] = useState<TelegramGroup | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<number | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [historyStarted, setHistoryStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ groups: TelegramGroup[]; count: number }>('/telegram/groups');
      setGroups(data.groups);
      setSelected(current => current ? data.groups.find(group => group.id === current.id) ?? null : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger les groupes Telegram.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const loadHistory = useCallback(async (group: TelegramGroup, beforeId: number | null, reset: boolean) => {
    setHistoryBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (beforeId !== null) params.set('before_id', String(beforeId));
      const data = await api<{ messages: GroupMessage[]; next_before_id: number | null; has_more: boolean }>(
        '/telegram/groups/' + encodeURIComponent(group.id) + '/history?' + params.toString()
      );
      setMessages(current => {
        const base = reset ? [] : current;
        const seen = new Set(base.map(message => message.id));
        return [...base, ...data.messages.filter(message => !seen.has(message.id))];
      });
      setHistoryCursor(data.next_before_id);
      setHasMoreHistory(data.has_more && data.next_before_id !== null);
      setHistoryStarted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de récupérer cet historique Telegram.');
    } finally {
      setHistoryBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    setMessages([]);
    setHistoryCursor(null);
    setHasMoreHistory(false);
    setHistoryStarted(false);
    setQuery('');
    void loadHistory(selected, null, true);
  }, [selected, loadHistory]);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: query, limit: '100' });
      const data = await api<{ messages: GroupMessage[] }>('/telegram/groups/' + encodeURIComponent(selected.id) + '/messages?' + params.toString());
      setMessages(data.messages);
      setHistoryCursor(null);
      setHasMoreHistory(false);
      setHistoryStarted(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recherche impossible dans ce groupe.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="groups-page">
    <PageHeader eyebrow="Telegram · Espaces accessibles" title="Groupes Telegram" subtitle="Retrouvez tous les groupes auxquels votre compte Telegram connecté a accès, puis parcourez leur historique." actions={<button className="btn ghost" onClick={() => void refresh()} disabled={loading}><LuRefreshCw size={16}/> Actualiser</button>} />
    <div className="note soft"><LuLock size={16}/> ORVYN affiche uniquement les groupes dont votre compte est membre. Les messages sont chargés depuis Telegram par pages de 100, sans ajouter de bot aux groupes.</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="groups-toolbar"><strong>{loading ? 'Chargement…' : groups.length + ' groupe(s) trouvé(s)'}</strong><span className="muted-text">Compte Telegram connecté</span></div>
    {loading ? <div className="resource-empty"><Spinner size={28}/><p>Synchronisation de tous vos groupes Telegram…</p></div> :
      groups.length === 0 ? <EmptyState icon={LuUsers} title="Aucun groupe détecté" text="Vérifiez que le bon compte Telegram est connecté et qu'il est membre de groupes." action={<button className="btn ghost" onClick={() => void refresh()}>Réessayer</button>}/> :
      <div className="groups-grid">{groups.map(group => <button key={group.id} className={'group-card ' + (selected?.id === group.id ? 'active' : '')} onClick={() => setSelected(group)}>
        <span className="group-card-icon"><LuUsers size={20}/></span>
        <span className="group-card-copy"><strong>{group.title}</strong><small>{group.username ? '@' + group.username : 'Groupe privé'} · {group.participants_count ? group.participants_count.toLocaleString('fr-FR') + ' membres' : 'Groupe'}</small><span className="group-kind">Groupe</span></span>
        <LuRadioTower size={16}/>
      </button>)}</div>}
    {selected && <section className="panel resource-explorer">
      <div className="panel-head"><h2><LuMessageSquare size={18}/> {historyStarted ? 'Historique' : 'Messages'} · {selected.title}</h2><span className="panel-sub">{messages.length} message(s)</span></div>
      <form className="group-search" onSubmit={search}>
        <label className="input-wrap"><LuSearch size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Rechercher un mot ou une expression…"/></label>
        <button className="btn primary" disabled={busy}>{busy ? <Spinner/> : <LuSearch size={16}/>} Rechercher</button>
      </form>
      {messages.length === 0 ? <p className="resource-hint">{historyBusy ? 'Récupération des messages accessibles…' : 'Aucun message textuel disponible dans cette page.'}</p> :
        <div className="group-messages">{messages.map(message => <article className="group-message" key={message.id}><div className="group-message-head"><strong>{message.sender || (message.sender_id ? 'Utilisateur ' + message.sender_id : 'Auteur indisponible')}</strong><small>{message.date ? new Date(message.date).toLocaleString('fr-FR') : 'Date indisponible'}</small></div><p>{message.text}</p></article>)}</div>}
      {historyStarted && !query.trim() && <div className="resource-hint">
        {hasMoreHistory ? <button className="btn ghost" disabled={historyBusy || historyCursor === null} onClick={() => selected && void loadHistory(selected, historyCursor, false)}>
          {historyBusy ? <Spinner/> : <LuHistory size={16}/>} Charger les 100 messages plus anciens
        </button> : <span>{messages.length > 0 ? 'Fin de l’historique accessible atteinte.' : 'Aucun ancien message textuel disponible.'}</span>}
      </div>}
    </section>}
  </div>;
}
"""
p('src/pages/Groups.tsx').write_text(groups_page)

# Sidebar language.
replace("src/shell/Shell.tsx", 'Dossiers suivis <b>{db.accounts.length}</b>', 'Comptes suivis <b>{db.accounts.length}</b>')
replace("src/shell/Shell.tsx", 'aria-label="Ajouter un dossier" title="Ajouter un dossier"', 'aria-label="Suivre un compte" title="Suivre un compte"')
replace("src/shell/Shell.tsx", 'Nouveau dossier</button>', 'Suivre un compte</button>')
replace("src/shell/Shell.tsx", 'aria-label="Ouvrir les dossiers"', 'aria-label="Ouvrir les comptes suivis"')

# Account tracking modal wording.
replace("src/components/AccountModals.tsx", 'label="Ajouter un compte Telegram"', 'label="Suivre un compte Telegram"')
replace("src/components/AccountModals.tsx", 'title="Ajouter un compte"', 'title="Suivre un compte"')
replace("src/components/AccountModals.tsx", 'toast(`@${username} ajouté — dossier ${acc.caseNo}`)', 'toast(`@${username} est maintenant suivi`)')

# Dossier gets dedicated Messages and Relations tabs.
dossier = p('src/investigation/Dossier.tsx')
dtext = dossier.read_text()
if "import { MessagesTab }" not in dtext:
    dtext = dtext.replace("import { AnalysisTab } from './tabs/AnalysisTab';", "import { AnalysisTab } from './tabs/AnalysisTab';\nimport { MessagesTab } from './tabs/MessagesTab';\nimport { RelationsTab } from './tabs/RelationsTab';", 1)
if "id: 'relations'" not in dtext:
    dtext = dtext.replace("  { id: 'signals', n: '02', label: 'Signaux et activité' },", "  { id: 'signals', n: '02', label: 'Signaux et activité' },\n  { id: 'messages', n: '03', label: 'Messages' },\n  { id: 'relations', n: '04', label: 'Relations publiques' },", 1)
if "tab === 'relations'" not in dtext:
    dtext = dtext.replace("{tab === 'signals' && <SignalsTab account={account} />}", "{tab === 'signals' && <SignalsTab account={account} />}\n              {tab === 'messages' && <MessagesTab account={account} />}\n              {tab === 'relations' && <RelationsTab account={account} />}", 1)
dossier.write_text(dtext)

replace("src/investigation/Dossier.tsx", 'Dossier d\'investigation', 'Dossier du compte')

# Public collection now targets confirmed authorship of personal accounts, not channel/group preview.
telegram_public = """import { api } from './telegram-api';

export interface TelegramPublicCollection {
  ok: true;
  source: "Telegram public indexed search";
  collectedAt: string;
  profile: { username: string; title: string | null; description: string | null };
  posts: Array<{ id: string; url: string; excerpt: string; publishedAt: string | null; sourceUsername?: string | null; sourceTitle?: string | null }>;
  counts: { found: number; inserted: number };
  limitations: string[];
}

/** Collecte des messages publics où Telegram confirme le compte personnel comme auteur. */
export async function collectTelegramPublicChannel(_client: unknown, _accountId: string, username: string): Promise<TelegramPublicCollection> {
  const clean = username.trim().replace(/^@/, "");
  const data = await api<{
    target_username: string;
    collected_at: string;
    posts: Array<{ id: string; date: string; excerpt: string; url: string; source_username?: string | null; source_title?: string | null }>;
    count: number;
    pages_scanned?: number;
  }>('/telegram/public-authored/' + encodeURIComponent(clean));

  return {
    ok: true,
    source: "Telegram public indexed search",
    collectedAt: data.collected_at,
    profile: { username: clean, title: null, description: null },
    posts: (data.posts || []).map((p) => ({
      id: String(p.id),
      url: p.url,
      excerpt: p.excerpt,
      publishedAt: p.date || null,
      sourceUsername: p.source_username || null,
      sourceTitle: p.source_title || null,
    })),
    counts: { found: data.count || 0, inserted: data.count || 0 },
    limitations: [
      "Recherche limitée aux publications publiques indexées par Telegram.",
      "Une publication est retenue uniquement lorsque Telegram confirme le compte personnel comme auteur.",
      "Les messages privés et les données cachées ne sont pas consultés.",
    ],
  };
}
"""
p("src/services/telegram-public.ts").write_text(telegram_public)

# Stop automatically loading the user's groups/channels while keeping legacy type compatibility.
tg = """import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, type Group } from '../services/telegram-api';

export type TgState = 'checking' | 'disconnected' | 'connected' | 'unreachable';

interface TelegramCtx {
  state: TgState;
  groups: Group[];
  groupsLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  loadGroups: () => Promise<void>;
  disconnect: () => Promise<void>;
  lastSyncAt: string | null;
}

const Ctx = createContext<TelegramCtx | null>(null);

export function TelegramProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TgState>('checking');
  const [groups] = useState<Group[]>([]);
  const [groupsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const loadGroups = useCallback(async () => {
    // Intentionally disabled: ORVYN follows personal accounts, not groups/channels.
    return;
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const r = await api<{ connected: boolean }>('/telegram/status');
      if (!alive.current) return;
      setState(r.connected ? 'connected' : 'disconnected');
      setLastSyncAt(r.connected ? new Date().toISOString() : null);
    } catch (e) {
      if (!alive.current) return;
      setState('unreachable');
      setError(e instanceof Error ? e.message : 'Serveur indisponible.');
    }
  }, []);

  const disconnect = useCallback(async () => {
    await api('/telegram/disconnect', 'DELETE');
    setLastSyncAt(null);
    setState('disconnected');
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo(() => ({ state, groups, groupsLoading, error, refresh, loadGroups, disconnect, lastSyncAt }),
    [state, groups, groupsLoading, error, refresh, loadGroups, disconnect, lastSyncAt]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTelegram(): TelegramCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTelegram doit être utilisé dans <TelegramProvider>');
  return c;
}
"""
p("src/telegram/TelegramContext.tsx").write_text(tg)

# Account-centric overview.
overview = """import { useState, type FormEvent } from 'react';
import { LuFolderOpen, LuEye, LuTriangleAlert, LuArrowRight, LuPlug, LuCircleCheck, LuRefreshCw, LuSearch, LuMessageSquare } from 'react-icons/lu';
import { Avatar, EmptyState, Skeleton, Spinner, useToast } from '../components/ui';
import { LogRow } from '../components/LogRow';
import { PageHeader, useUserDisplay } from '../shell/Shell';
import { useStore } from '../store/store';
import { useTelegram } from '../telegram/TelegramContext';
import { parseUsername, relativeTime, formatDate } from '../lib';
import type { LogEntry } from '../types';
import type { RouteId } from '../shell/routes';

function Stat({ icon: Icon, label, value, hint, loading }: { icon: typeof LuEye; label: string; value: string | number; hint?: string; loading?: boolean }) {
  return (
    <div className="stat">
      <span className="stat-ico"><Icon size={18} strokeWidth={1.7} /></span>
      <span className="stat-lab">{label}</span>
      {loading ? <Skeleton h={30} w={60} /> : <strong className="stat-val">{value}</strong>}
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function Overview({ go, openDossier, onConnect }: { go: (r: RouteId) => void; openDossier: (id: string) => void; onConnect: () => void }) {
  const { ready, db, addAccount } = useStore();
  const tg = useTelegram();
  const toast = useToast();
  const { name } = useUserDisplay();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const start = (e: FormEvent) => {
    e.preventDefault();
    const username = parseUsername(value);
    if (!username) return setError('@username ou lien t.me invalide.');
    const existing = db.accounts.find((a) => a.username.toLowerCase() === username.toLowerCase());
    if (existing) { setValue(''); return openDossier(existing.id); }
    const acc = addAccount(username);
    setValue('');
    toast('@' + username + ' est maintenant suivi');
    openDossier(acc.id);
  };

  const observations = db.accounts.reduce((n, a) => n + a.posts.length + a.mentions.length + a.profileChanges.length, 0);
  const messages = db.accounts.reduce((n, a) => n + (a.posts || []).length, 0);
  const alerts = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil');
  const activity = db.log.slice(0, 5);
  const openFor = (l: LogEntry) => (l.accountId && db.accounts.some((a) => a.id === l.accountId) ? () => openDossier(l.accountId!) : undefined);
  const recentMessages = db.accounts.flatMap((a) => (a.posts || []).map((p) => ({ a, p }))).sort((x, y) => +new Date(y.p.at) - +new Date(x.p.at)).slice(0, 5);
  const followed = db.accounts.slice(0, 6);

  const hour = new Date().getHours();
  const hello = hour < 5 || hour >= 18 ? 'Bonsoir' : 'Bonjour';

  return (
    <>
      <PageHeader eyebrow="Vue d’ensemble" title={hello + ', ' + name.split(' ')[0]} subtitle="Votre espace de travail pour suivre des comptes Telegram personnels et leurs informations publiques." />

      <section className={'tg-status ' + tg.state}>
        <span className="tg-status-ico">{tg.state === 'connected' ? <LuCircleCheck size={22} /> : tg.state === 'checking' ? <Spinner size={20} /> : <LuPlug size={22} />}</span>
        <div className="tg-status-text">
          {tg.state === 'connected' && (<><strong>Compte Telegram connecté</strong><span>Prêt pour les recherches et collectes publiques{tg.lastSyncAt ? ' · vérifié ' + relativeTime(tg.lastSyncAt) : ''}</span></>)}
          {tg.state === 'checking' && (<><strong>Vérification de la connexion…</strong><span>Contact du serveur Telegram.</span></>)}
          {tg.state === 'disconnected' && (<><strong>Aucun compte Telegram connecté</strong><span>Connectez votre compte pour lancer les collectes publiques.</span></>)}
          {tg.state === 'unreachable' && (<><strong>Serveur Telegram injoignable</strong><span>{tg.error ?? 'Réessayez dans un instant.'}</span></>)}
        </div>
        {tg.state === 'disconnected' && <button className="btn primary" onClick={onConnect}>Connecter Telegram</button>}
        {tg.state === 'unreachable' && <button className="btn ghost" onClick={() => void tg.refresh()}><LuRefreshCw size={16} /> Réessayer</button>}
      </section>

      <div className="stats">
        <Stat icon={LuFolderOpen} label="Comptes suivis" value={db.accounts.length} loading={!ready} hint="Dossiers personnels" />
        <Stat icon={LuMessageSquare} label="Messages publics" value={messages} loading={!ready} hint="Auteur confirmé" />
        <Stat icon={LuEye} label="Observations" value={observations} loading={!ready} hint="Publications, mentions, changements" />
        <Stat icon={LuTriangleAlert} label="Alertes" value={alerts.length} loading={!ready} />
      </div>

      <div className="grid-main">
        <div className="col">
          <section className="panel accent">
            <div className="panel-head"><h2>Suivre un compte personnel</h2></div>
            <form className="pad inv-form" onSubmit={start}>
              <label className="input-wrap"><LuSearch size={18} /><input value={value} onChange={(e) => { setValue(e.target.value); setError(null); }} placeholder="@username ou t.me/…" autoCapitalize="none" spellCheck={false} aria-label="Compte Telegram personnel" /></label>
              <button className="btn primary" disabled={!value.trim()}>Commencer le suivi <LuArrowRight size={16} /></button>
              <p className={error ? 'form-error' : 'muted-text'}>{error ?? 'Compte personnel public uniquement — aucune donnée privée consultée.'}</p>
            </form>
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Activité récente</h2><button className="link-btn" onClick={() => go('activity')}>Tout voir <LuArrowRight size={14} /></button></div>
            {!ready ? <div className="pad"><Skeleton h={18} /><Skeleton h={18} w="75%" style={{ marginTop: 12 }} /></div> : activity.length ? activity.map((l) => <LogRow key={l.id} entry={l} onOpen={openFor(l)} />) : <EmptyState icon={LuEye} title="Aucune activité" text="Les observations de vos comptes suivis apparaîtront ici." />}
          </section>

          <section className="panel">
            <div className="panel-head"><h2>Derniers messages</h2><button className="link-btn" onClick={() => go('messages')}>Voir les messages <LuArrowRight size={14} /></button></div>
            {recentMessages.length ? <ul className="disc">{recentMessages.map(({ a, p }) => (
              <li key={a.id + p.id}><button onClick={() => openDossier(a.id)}><LuMessageSquare size={16} /><span><strong>@{a.username}</strong><em>{p.excerpt}</em></span><small>{formatDate(p.at)}</small></button></li>
            ))}</ul> : <EmptyState icon={LuMessageSquare} title="Aucun message collecté" text="Ouvrez un compte suivi puis lancez la collecte des messages publics." />}
          </section>
        </div>

        <aside className="col">
          <section className="panel">
            <div className="panel-head"><h2>Comptes suivis</h2><button className="link-btn" onClick={() => go('dossiers')}>Tous <LuArrowRight size={14} /></button></div>
            {followed.length ? <ul className="quick">{followed.map((a) => <li key={a.id}><button onClick={() => openDossier(a.id)}><Avatar account={a} size={36} /><span><strong>{a.displayName || '@' + a.username}</strong><small>@{a.username}</small></span></button></li>)}</ul> : <EmptyState icon={LuFolderOpen} title="Aucun compte suivi" text="Ajoutez un @username pour créer votre premier dossier." />}
          </section>
        </aside>
      </div>
    </>
  );
}
"""
p("src/pages/Overview.tsx").write_text(overview)

# Account-centric Explore page.
explore = """import { useState, type FormEvent } from 'react';
import { LuSearch, LuArrowRight, LuFolderOpen, LuMessageSquare } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { useStore } from '../store/store';
import { useToast } from '../components/ui';
import { parseUsername } from '../lib';
import type { RouteId } from '../shell/routes';

export function ExplorePage({ go, openDossier }: { go: (r: RouteId) => void; openDossier: (id: string) => void }) {
  const { db, addAccount } = useStore();
  const toast = useToast();
  const [v, setV] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const u = parseUsername(v);
    if (!u) return setErr('Saisissez un @username ou un lien t.me valide.');
    const ex = db.accounts.find((a) => a.username.toLowerCase() === u.toLowerCase());
    if (ex) return openDossier(ex.id);
    const a = addAccount(u); toast('@' + u + ' est maintenant suivi'); openDossier(a.id);
  };
  return (
    <>
      <PageHeader eyebrow="Suivi" title="Explorer un compte personnel" subtitle="Recherchez un compte Telegram public et ouvrez son dossier de suivi." />
      <section className="panel accent">
        <div className="panel-head"><h2>Rechercher un compte Telegram</h2></div>
        <form className="pad inv-form wide" onSubmit={submit}>
          <label className="input-wrap"><LuSearch size={18} /><input value={v} onChange={(e) => { setV(e.target.value); setErr(null); }} placeholder="@username ou https://t.me/…" autoCapitalize="none" spellCheck={false} /></label>
          <button className="btn primary" disabled={!v.trim()}>Ouvrir le dossier <LuArrowRight size={16} /></button>
          <p className={err ? 'form-error' : 'muted-text'}>{err ?? 'Comptes personnels publics uniquement.'}</p>
        </form>
      </section>
      <div className="cards3">
        <button className="panel link-card" onClick={() => go('dossiers')}><LuFolderOpen size={22} /><h3>Comptes suivis</h3><p>Retrouvez tous les comptes personnels déjà ajoutés à ORVYN.</p><span>Ouvrir <LuArrowRight size={14} /></span></button>
        <button className="panel link-card" onClick={() => go('messages')}><LuMessageSquare size={22} /><h3>Messages publics</h3><p>Consultez les publications publiques attribuées au compte suivi.</p><span>Ouvrir <LuArrowRight size={14} /></span></button>
      </div>
    </>
  );
}
"""
p("src/pages/Explore.tsx").write_text(explore)

# Dedicated global Messages screen.
messages = """import { useMemo, useState } from 'react';
import { LuMessageSquare, LuSearch, LuExternalLink, LuFolderOpen } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { EmptyState, Avatar } from '../components/ui';
import { useStore } from '../store/store';
import { formatDate } from '../lib';

export function MessagesScreen() {
  const { db } = useStore();
  const [query, setQuery] = useState('');
  const items = useMemo(() => db.accounts.flatMap((a) => a.posts.map((p) => ({ a, p })))
    .filter(({ a, p }) => !query.trim() || (('@' + a.username + ' ' + (a.displayName || '') + ' ' + p.excerpt).toLowerCase().includes(query.trim().toLowerCase())))
    .sort((x, y) => +new Date(y.p.at) - +new Date(x.p.at)), [db.accounts, query]);

  return (
    <>
      <PageHeader eyebrow="Suivi" title="Messages" subtitle="Messages publics attribués à des comptes personnels suivis par ORVYN." />
      <section className="panel">
        <div className="panel-head"><h2>Messages publics</h2><span className="panel-sub">{items.length} résultat(s)</span></div>
        <div className="pad">
          <label className="input-wrap"><LuSearch size={18} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher dans les messages…" /></label>
        </div>
        {!items.length ? <EmptyState icon={LuMessageSquare} title="Aucun message" text="Ajoutez un compte personnel puis lancez la collecte des messages publics depuis son dossier." /> : (
          <ul className="message-feed">
            {items.map(({ a, p }) => (
              <li key={a.id + ':' + p.id} className="message-card">
                <div className="message-card-head">
                  <Avatar account={a} size={38} />
                  <div><strong>@{a.username}</strong><small>Auteur confirmé · {formatDate(p.at, true)}</small></div>
                </div>
                <p>{p.excerpt}</p>
                {p.url && <a href={p.url} target="_blank" rel="noreferrer" className="message-source">Ouvrir la source <LuExternalLink size={14} /></a>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
"""
p("src/screens/Messages.tsx").write_text(messages)

# Messages inside each personal dossier: authored messages + public mentions.
messages_tab = """import { useState } from 'react';
import { LuMessageSquare, LuAtSign, LuRefreshCw, LuExternalLink } from 'react-icons/lu';
import { Section } from '../shared';
import { EmptyState } from '../../components/ui';
import { useStore } from '../../store/store';
import { api } from '../../services/telegram-api';
import { collectTelegramPublicChannel } from '../../services/telegram-public';
import { supabase } from '../../lib/supabase';
import { formatDate } from '../../lib';
import type { TgAccount } from '../../types';

type MentionResult = { id: string; date: string; excerpt: string; url: string; source_username?: string | null; source_title?: string | null; author_attribution?: 'target' | 'other' | 'unknown'; author_username?: string | null };

export function MessagesTab({ account: a }: { account: TgAccount }) {
  const { applyCollectedPosts } = useStore();
  const [busy, setBusy] = useState(false);
  const [mentionBusy, setMentionBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mentions, setMentions] = useState<MentionResult[]>([]);

  const collectAuthored = async () => {
    setBusy(true); setMessage(null); setError(null);
    try {
      const result = await api<{ posts: Array<{ id: string; at: string; excerpt: string; url: string; source_username?: string; source_title?: string }>; count: number }>('/telegram/public-authored/' + encodeURIComponent(a.username));
      const posts = result.posts || [];
      applyCollectedPosts(a.id, posts.map((p) => ({ id: p.id, at: p.at, excerpt: p.excerpt, url: p.url })), { title: null, description: null });
      await savePublicObservations(supabase, a.username, posts.map((p) => ({ sourceName: 'Telegram', sourceUrl: p.url, sourceRecordId: 'telegram-authored:' + p.id, eventType: 'public_post', contentText: p.excerpt, publishedAt: p.at, metadata: { author_attribution: 'target', author_username: a.username, source_username: p.source_username || null, source_title: p.source_title || null, identity_match: 'telegram_entity_confirmed' } })));
      await refreshSavedObservations();
      setMessage(posts.length + ' message(s) public(s) trouvé(s) et enregistré(s).');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La collecte des messages a échoué.');
    } finally { setBusy(false); }
  };

  const collectMentions = async () => {
    setMentionBusy(true); setError(null);
    try {
      const r = await api<{ posts: MentionResult[]; count: number }>('/telegram/public-mentions/' + encodeURIComponent(a.username));
      setMentions(r.posts || []);
      await savePublicObservations(supabase, a.username, (r.posts || []).map((p) => ({ sourceName: 'Telegram', sourceUrl: p.url, sourceRecordId: 'telegram-mention:' + p.id, eventType: 'mention', contentText: p.excerpt, publishedAt: p.date, metadata: { author_attribution: p.author_attribution || 'unknown', author_username: p.author_username || null, source_username: p.source_username || null, source_title: p.source_title || null, target_username: a.username } })));
      await refreshSavedObservations();
      setMessage((r.count || 0) + ' mention(s) publique(s) trouvée(s) et enregistrée(s).');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La recherche des mentions a échoué.');
    } finally { setMentionBusy(false); }
  };

  return (
    <>
      <Section title="Messages du compte">
        <p className="muted-text">Publications publiques pour lesquelles Telegram confirme que <strong>@{a.username}</strong> est l’auteur. La recherche est limitée aux messages publics indexés.</p>
        <button className="btn secondary" onClick={collectAuthored} disabled={busy}><LuRefreshCw size={15} className={busy ? 'spin' : ''} /> {busy ? 'Recherche…' : 'Actualiser les messages publics'}</button>
        {message && <p className="muted-text" role="status">{message}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {!(a.posts || []).length ? <EmptyState icon={LuMessageSquare} title="Aucun message collecté" text="Lancez la recherche des messages publics de ce compte." /> : (
          <ul className="rows">
            {[...(a.posts || [])].sort((x, y) => +new Date(y.at) - +new Date(x.at)).map((p) => (
              <li key={p.id}>
                <span className="mini-icon k-publication"><LuMessageSquare size={16} /></span>
                <span className="rows-main"><strong>{p.excerpt}</strong><small>{formatDate(p.at, true)} · auteur confirmé</small></span>
                {p.url && <a href={p.url} target="_blank" rel="noreferrer" aria-label="Ouvrir la source"><LuExternalLink size={15} /></a>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Mentions publiques">
        <p className="muted-text">Publications publiques contenant explicitement <strong>@{a.username}</strong>. Elles ne sont pas présentées comme des messages écrits par le compte.</p>
        <button className="btn secondary" onClick={collectMentions} disabled={mentionBusy}><LuAtSign size={15} /> {mentionBusy ? 'Recherche…' : 'Rechercher les mentions publiques'}</button>
        {!mentions.length ? <EmptyState icon={LuAtSign} title="Aucune mention chargée" text="Lancez la recherche pour interroger les messages publics indexés." /> : (
          <ul className="rows">
            {mentions.map((m) => (
              <li key={m.id}>
                <span className="mini-icon k-observation"><LuAtSign size={16} /></span>
                <span className="rows-main"><strong>{m.excerpt}</strong><small>{m.source_title || (m.source_username ? '@' + m.source_username : 'Source publique')} · {formatDate(m.date, true)}</small></span>
                {m.url && <a href={m.url} target="_blank" rel="noreferrer" aria-label="Ouvrir la source"><LuExternalLink size={15} /></a>}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
"""
messages_tab = messages_tab.replace("import { useState } from 'react';", "import { useEffect, useState } from 'react';", 1)
messages_tab = messages_tab.replace("import { collectTelegramPublicChannel } from '../../services/telegram-public';\n", '', 1)
messages_tab = messages_tab.replace("import { supabase } from '../../lib/supabase';", "import { supabase } from '../../lib/supabase';\nimport { loadPublicObservations, savePublicObservations } from '../../services/observations';", 1)
messages_tab = messages_tab.replace("  const [mentions, setMentions] = useState<MentionResult[]>([]);", "  const [mentions, setMentions] = useState<MentionResult[]>([]);\n  const [savedObservations, setSavedObservations] = useState<any[]>([]);", 1)
messages_tab = messages_tab.replace("  const collectAuthored = async () => {", "  useEffect(() => { let active = true; loadPublicObservations(supabase, a.username).then((rows) => { if (active) setSavedObservations(rows); }).catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Impossible de charger les observations.'); }); return () => { active = false; }; }, [a.username]);\n  const refreshSavedObservations = async () => { setSavedObservations(await loadPublicObservations(supabase, a.username)); };\n\n  const collectAuthored = async () => {", 1)
messages_tab = messages_tab.replace('      <Section title="Messages du compte">', "      <Section title=\"Observations enregistrées\"><p className=\"muted-text\">Historique conservé dans votre espace ORVYN avec les sources et les dates disponibles.</p>{!savedObservations.length ? <EmptyState icon={LuMessageSquare} title=\"Aucune observation enregistrée\" text=\"Les collectes publiques apparaîtront ici.\" /> : <ul className=\"rows\">{savedObservations.map((item) => <li key={item.id}><span className=\"mini-icon k-observation\"><LuMessageSquare size={16} /></span><span className=\"rows-main\"><strong>{item.content_text || item.event_type}</strong><small>{item.source_name} · publication : {item.published_at ? formatDate(item.published_at, true) : 'date indisponible'} · collecté : {formatDate(item.observed_at, true)}</small><small>{item.metadata?.author_attribution === 'target' ? 'Auteur confirmé' : item.event_type === 'mention' ? 'Mention publique — auteur distinct ou inconnu' : 'Correspondance non vérifiée'}</small></span>{item.source_url && <a href={item.source_url} target=\"_blank\" rel=\"noreferrer\" aria-label=\"Ouvrir la source\"><LuExternalLink size={15} /></a>}</li>)}</ul>}</Section>\\n      <Section title=\"Messages du compte\">", 1)
p("src/services/observations.ts").write_text("import type { SupabaseClient } from '@supabase/supabase-js';\n\nexport type PublicObservationInput = { sourceName: string; sourceUrl: string | null; sourceRecordId: string; eventType: 'public_post' | 'mention' | 'profile_change' | 'public_activity' | 'other'; contentText: string | null; publishedAt: string | null; metadata?: Record<string, unknown> };\n\nasync function getTrackedAccount(client: SupabaseClient, username: string) {\n  const { data: auth, error: authError } = await client.auth.getUser();\n  if (authError || !auth.user) throw new Error('Reconnectez-vous pour enregistrer les observations.');\n  const userId = auth.user.id;\n  const handle = username.trim().replace(/^@/, '').toLowerCase();\n  let { data, error } = await client.from('tracked_accounts').select('id').eq('user_id', userId).eq('platform', 'telegram').eq('handle', handle).maybeSingle();\n  if (error) throw error;\n  if (!data) {\n    const inserted = await client.from('tracked_accounts').insert({ user_id: userId, platform: 'telegram', handle, public_url: 'https://t.me/' + handle, status: 'active' }).select('id').single();\n    if (inserted.error) {\n      const retry = await client.from('tracked_accounts').select('id').eq('user_id', userId).eq('platform', 'telegram').eq('handle', handle).maybeSingle();\n      if (retry.error || !retry.data) throw inserted.error;\n      data = retry.data;\n    } else data = inserted.data;\n  }\n  return { userId, accountId: data.id as string };\n}\n\nexport async function savePublicObservations(client: SupabaseClient, username: string, items: PublicObservationInput[]) {\n  if (!items.length) return;\n  const { userId, accountId } = await getTrackedAccount(client, username);\n  const observedAt = new Date().toISOString();\n  const rows = items.filter((item) => item.sourceRecordId).map((item) => ({ account_id: accountId, user_id: userId, source_name: item.sourceName.slice(0, 120), source_url: item.sourceUrl, source_record_id: item.sourceRecordId.slice(0, 1000), event_type: item.eventType, content_text: item.contentText ? item.contentText.slice(0, 4000) : null, published_at: item.publishedAt, observed_at: observedAt, metadata: { ...(item.metadata || {}), provenance: 'public_source', identity_match: (item.metadata || {}).identity_match || 'unverified' } }));\n  if (!rows.length) return;\n  const { error } = await client.from('observations').upsert(rows, { onConflict: 'account_id,source_record_id' });\n  if (error) throw error;\n}\n\nexport async function loadPublicObservations(client: SupabaseClient, username: string) {\n  const { userId, accountId } = await getTrackedAccount(client, username);\n  const { data, error } = await client.from('observations').select('id,source_name,source_url,source_record_id,event_type,content_text,published_at,observed_at,metadata').eq('user_id', userId).eq('account_id', accountId).order('observed_at', { ascending: false }).limit(500);\n  if (error) throw error;\n  return data || [];\n}")

p("src/investigation/tabs/MessagesTab.tsx").write_text(messages_tab)

# Phase 9: expose the multi-provider public index in the packaged frontend.
message_file = p("src/investigation/tabs/MessagesTab.tsx")
message_source = message_file.read_text()
message_source = message_source.replace(
    "  const [mentions, setMentions] = useState<MentionResult[]>([]);",
    "  const [mentions, setMentions] = useState<MentionResult[]>([]);\n  const [indexResults, setIndexResults] = useState<any | null>(null);\n  const [indexBusy, setIndexBusy] = useState(false);",
    1,
)
message_source = message_source.replace(
    "  const collectAuthored = async () => {",
    """  const searchExternalIndexes = async () => {
    setIndexBusy(true); setError(null); setIndexResults(null);
    try {
      const result = await api<any>('/telegram/public-index/' + encodeURIComponent(a.username));
      setIndexResults(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La recherche dans les index externes a échoué.');
    } finally { setIndexBusy(false); }
  };

  const collectAuthored = async () => {""",
    1,
)
message_source = message_source.replace(
    '      <Section title="Messages du compte">',
    """      <Section title="Index publics externes">
        <p className="muted-text">Explore plusieurs index publics. Les correspondances de username hors Telegram ne prouvent pas une identité commune.</p>
        <button className="btn secondary" onClick={searchExternalIndexes} disabled={indexBusy}><LuRefreshCw size={15} className={indexBusy ? 'spin' : ''} /> {indexBusy ? 'Exploration…' : 'Explorer les index externes'}</button>
        {indexResults && <>
          <p className="muted-text" role="status">{indexResults.count} résultat(s) · {indexResults.providers.map((provider: any) => provider.name + ': ' + provider.count + ' (' + provider.status + ')').join(' · ')}</p>
          {indexResults.results.map((item: any) => <li key={item.url} className="row">
            <span className="rows-main"><strong>{item.title}</strong><small>{item.provider} · {item.domain} · correspondance non vérifiée</small>{item.snippet && <small>{item.snippet}</small>}</span>
            <a href={item.url} target="_blank" rel="noreferrer" aria-label="Ouvrir la source"><LuExternalLink size={15} /></a>
          </li>)}
          {!indexResults.count && <p className="muted-text">Aucun résultat retourné par les fournisseurs disponibles.</p>}
        </>}
      </Section>
      <Section title="Messages du compte">""",
    1,
)
message_source = message_source.replace(
    "      setIndexResults(result);",
    "      await savePublicObservations(supabase, a.username, (result.results || []).map((item: any) => ({ sourceName: item.provider || 'External index', sourceUrl: item.url, sourceRecordId: 'external-index:' + (item.provider || 'unknown') + ':' + item.url, eventType: 'other', contentText: item.snippet || item.title || null, publishedAt: item.published_at || null, metadata: { provider: item.provider || null, domain: item.domain || null, match_basis: item.match_basis || 'exact_username_query', identity_match: 'unverified' } })));\n      await refreshSavedObservations();\n      setIndexResults(result);",
    1,
)
message_file.write_text(message_source)


# Phase 5: transparent usage and billing status; no payment provider is configured.
usage_screen = r'''import { LuCreditCard, LuShieldCheck, LuHeartHandshake, LuDatabase } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { useStore } from '../store/store';

export function UsageScreen() {
  const { db } = useStore();
  const accounts = db.accounts.length;
  const messages = db.accounts.reduce((n, a) => n + (a.posts || []).length, 0);
  const mentions = db.accounts.reduce((n, a) => n + (a.mentions || []).length, 0);
  const observations = messages + mentions + db.accounts.reduce((n, a) => n + (a.profileChanges || []).length, 0);
  return (
    <>
      <PageHeader eyebrow="Compte" title="Utilisation et tarifs" subtitle="Transparence sur l’utilisation du service, la facturation et la protection des données." />
      <section className="panel">
        <div className="panel-head"><h2><LuCreditCard size={18} /> Facturation</h2><span className="status-pill">Non activée</span></div>
        <div className="pad">
          <p><strong>Aucun paiement n’est actuellement activé dans ORVYN.</strong></p>
          <p className="muted-text">Aucun prélèvement, crédit payant ou tarif n’est appliqué. La facturation à l’usage sera annoncée ici avec ses unités, ses prix et ses conditions avant toute activation.</p>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2><LuDatabase size={18} /> Activité enregistrée dans cet espace</h2></div>
        <div className="stats">
          <div className="stat"><span className="stat-lab">Comptes suivis</span><strong className="stat-val">{accounts}</strong></div>
          <div className="stat"><span className="stat-lab">Messages du compte</span><strong className="stat-val">{messages}</strong></div>
          <div className="stat"><span className="stat-lab">Mentions publiques</span><strong className="stat-val">{mentions}</strong></div>
          <div className="stat"><span className="stat-lab">Observations disponibles</span><strong className="stat-val">{observations}</strong></div>
        </div>
        <p className="muted-text pad">Ces compteurs décrivent les éléments actuellement enregistrés dans votre interface. Ils ne constituent pas une facture ni un décompte financier.</p>
      </section>
      <section className="panel">
        <div className="panel-head"><h2><LuShieldCheck size={18} /> Données et sécurité</h2></div>
        <div className="pad">
          <ul className="plain-list">
            <li>Les sessions Telegram sont chiffrées côté serveur et isolées par identifiant de compte ORVYN.</li>
            <li>Les identifiants de session et codes de connexion ne sont pas affichés dans l’interface.</li>
            <li>Les collectes de recherche portent sur des contenus publics accessibles via Telegram.</li>
            <li>Les limites de requêtes protègent les points d’authentification et de recherche.</li>
          </ul>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2><LuHeartHandshake size={18} /> Contribution humanitaire</h2></div>
        <div className="pad">
          <p className="muted-text">Aucun pourcentage de revenu ni versement humanitaire n’est annoncé à ce stade. Une contribution ne sera affichée comme active que lorsqu’un mécanisme traçable et vérifiable sera défini.</p>
        </div>
      </section>
    </>
  );
}
'''
p('src/screens/Usage.tsx').write_text(usage_screen);

print("ORVYN personal-account/message patch applied")

relations_tab = r'''import { LuNetwork, LuExternalLink, LuMessageSquare } from 'react-icons/lu';
import { Section } from '../shared';
import { EmptyState } from '../../components/ui';
import { formatDate } from '../../lib';
import type { TgAccount } from '../../types';

export function RelationsTab({ account: a }: { account: TgAccount }) {
  const posts = a.posts || [];
  const sources = new Map<string, { username: string; title: string | null; count: number; latest: string; url: string | null }>();
  for (const p of posts) { const username = p.url?.match(/t\.me\/([^/]+)/)?.[1] || 'source-inconnue'; const old = sources.get(username); sources.set(username, { username, title: old?.title || null, count: (old?.count || 0) + 1, latest: !old || new Date(p.at) > new Date(old.latest) ? p.at : old.latest, url: p.url }); }
  const rows = [...sources.values()].sort((a,b) => b.count - a.count || +new Date(b.latest) - +new Date(a.latest));
  return <>
    <Section title="Relations publiques observées">
      <p className="muted-text">Sources publiques dans lesquelles Telegram confirme que <strong>@{a.username}</strong> a publié. Aucun lien privé ou caché n'est inféré.</p>
      {!rows.length ? <EmptyState icon={LuNetwork} title="Aucune relation publique observée" text="Collectez les messages publics du compte pour construire cette cartographie." /> : <ul className="rows">{rows.map((r) => <li key={r.username}><span className="mini-icon k-observation"><LuNetwork size={16} /></span><span className="rows-main"><strong>{r.title || '@' + r.username}</strong><small>@{r.username} · {r.count} publication(s) · dernière : {formatDate(r.latest, true)}</small></span>{r.url && <a href={r.url} target="_blank" rel="noreferrer" aria-label="Ouvrir la source"><LuExternalLink size={15} /></a>}</li>)}</ul>}
    </Section>
    <Section title="Synthèse">
      <div className="panel"><div className="pad"><strong><LuMessageSquare size={15} /> {posts.length} publication(s) attribuée(s)</strong><p className="muted-text">Cette cartographie repose uniquement sur des publications publiques observables.</p></div></div>
    </Section>
  </>;
}
'''
p('src/investigation/tabs/RelationsTab.tsx').write_text(relations_tab)

# Phase 4: chronological evidence timeline for personal-account dossiers.
timeline_tab = r'''import { useMemo, useState } from 'react';
import { LuClock3, LuExternalLink, LuFilter, LuMessageSquare, LuAtSign, LuUserRound } from 'react-icons/lu';
import { Section } from '../shared';
import { EmptyState } from '../../components/ui';
import { formatDate } from '../../lib';
import type { TgAccount } from '../../types';

type TimelineEvent = {
  key: string;
  kind: 'message' | 'mention' | 'profile';
  title: string;
  detail: string;
  publishedAt: string | null;
  observedAt: string | null;
  sourceUrl: string | null;
  verification: string;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}
function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

export function TimelineTab({ account }: { account: TgAccount }) {
  const [kind, setKind] = useState<'all' | TimelineEvent['kind']>('all');
  const events = useMemo(() => {
    const result: TimelineEvent[] = [];
    for (const raw of (account.posts || []) as unknown[]) {
      const p = asRecord(raw);
      const id = asText(p.id) || asText(p.url) || String(result.length);
      result.push({
        key: 'post:' + id,
        kind: 'message',
        title: 'Message public du compte',
        detail: asText(p.excerpt) || 'Contenu non disponible.',
        publishedAt: asText(p.at) || asText(p.date) || null,
        observedAt: asText(p.collectedAt) || asText(p.collected_at) || null,
        sourceUrl: asText(p.url),
        verification: 'Auteur confirmé par Telegram',
      });
    }
    for (const raw of ((account as unknown as Record<string, unknown>).mentions || []) as unknown[]) {
      const p = asRecord(raw);
      const id = asText(p.id) || asText(p.url) || String(result.length);
      result.push({
        key: 'mention:' + id,
        kind: 'mention',
        title: 'Mention publique',
        detail: asText(p.excerpt) || asText(p.text) || 'Contenu non disponible.',
        publishedAt: asText(p.at) || asText(p.date) || null,
        observedAt: asText(p.collectedAt) || asText(p.collected_at) || null,
        sourceUrl: asText(p.url),
        verification: 'Mention explicite dans une source publique',
      });
    }
    for (const raw of ((account as unknown as Record<string, unknown>).profileChanges || []) as unknown[]) {
      const p = asRecord(raw);
      const id = asText(p.id) || String(result.length);
      result.push({
        key: 'profile:' + id,
        kind: 'profile',
        title: 'Observation de profil',
        detail: asText(p.description) || asText(p.label) || asText(p.field) || 'Changement de profil observé.',
        publishedAt: asText(p.at) || asText(p.date) || null,
        observedAt: asText(p.observedAt) || asText(p.observed_at) || null,
        sourceUrl: asText(p.url) || asText(p.sourceUrl),
        verification: 'Observation enregistrée',
      });
    }
    return result.sort((a, b) => {
      const da = a.publishedAt || a.observedAt;
      const db = b.publishedAt || b.observedAt;
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return +new Date(db) - +new Date(da);
    });
  }, [account]);
  const visible = kind === 'all' ? events : events.filter((event) => event.kind === kind);
  const iconFor = (event: TimelineEvent) => event.kind === 'message' ? <LuMessageSquare size={16} /> : event.kind === 'mention' ? <LuAtSign size={16} /> : <LuUserRound size={16} />;
  return (
    <Section title="Chronologie et éléments de preuve">
      <p className="muted-text">Chaque événement est rattaché à une observation disponible. La date de publication et la date de collecte sont séparées lorsqu'elles sont connues.</p>
      <div className="timeline-filters" role="group" aria-label="Filtrer la chronologie">
        <button className={kind === 'all' ? 'btn primary' : 'btn secondary'} onClick={() => setKind('all')}><LuFilter size={14} /> Tout ({events.length})</button>
        <button className={kind === 'message' ? 'btn primary' : 'btn secondary'} onClick={() => setKind('message')}>Messages</button>
        <button className={kind === 'mention' ? 'btn primary' : 'btn secondary'} onClick={() => setKind('mention')}>Mentions</button>
        <button className={kind === 'profile' ? 'btn primary' : 'btn secondary'} onClick={() => setKind('profile')}>Profil</button>
      </div>
      {!visible.length ? <EmptyState icon={LuClock3} title="Aucun événement vérifiable" text="La chronologie se remplit à partir des messages, mentions et observations réellement collectés. Aucune date ou activité n'est inventée." /> : (
        <ol className="evidence-timeline">
          {visible.map((event) => (
            <li key={event.key} className="evidence-event">
              <span className="mini-icon k-observation">{iconFor(event)}</span>
              <div className="evidence-event-body">
                <strong>{event.title}</strong>
                <p>{event.detail}</p>
                <small>Publication : {event.publishedAt ? formatDate(event.publishedAt, true) : 'date indisponible'}</small>
                <small>Collecte / observation : {event.observedAt ? formatDate(event.observedAt, true) : 'date non enregistrée'}</small>
                <small>{event.verification}</small>
                {event.sourceUrl && <a href={event.sourceUrl} target="_blank" rel="noreferrer">Consulter la preuve <LuExternalLink size={13} /></a>}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="muted-text">Les évolutions ne sont comparées que lorsque plusieurs observations datées existent. Une chronologie incomplète ne permet pas de conclure à une absence d'activité.</p>
    </Section>
  );
}
'''
p('src/investigation/tabs/TimelineTab.tsx').write_text(timeline_tab)

# Add the timeline to the existing dossier navigation without changing other tabs.
dossier = p('src/investigation/Dossier.tsx')
dtext = dossier.read_text()
if "import { TimelineTab }" not in dtext:
    dtext = dtext.replace("import { RelationsTab } from './tabs/RelationsTab';", "import { RelationsTab } from './tabs/RelationsTab';\nimport { TimelineTab } from './tabs/TimelineTab';", 1)
if "id: 'timeline'" not in dtext:
    dtext = dtext.replace("{ id: 'relations', n: '04', label: 'Relations publiques' },", "{ id: 'relations', n: '04', label: 'Relations publiques' },\n  { id: 'timeline', n: '05', label: 'Chronologie et preuves' },", 1)
if "tab === 'timeline'" not in dtext:
    dtext = dtext.replace("{tab === 'relations' && <RelationsTab account={account} />}", "{tab === 'relations' && <RelationsTab account={account} />}\n              {tab === 'timeline' && <TimelineTab account={account} />}", 1)
dossier.write_text(dtext)


# Register the bot screen in the workspace after the other screen injections.
replace("src/App.tsx",
        "import { UsageScreen } from './screens/Usage';",
        "import { UsageScreen } from './screens/Usage';\nimport { BotsScreen } from './screens/Bots';")
replace("src/App.tsx",
        "{route === 'messages' && <MessagesScreen />}",
        "{route === 'messages' && <MessagesScreen />}\n          {route === 'bots' && <BotsScreen />}")

# Telegram Bot API management screen
p("src/screens/Bots.tsx").write_text("import { useEffect, useState, type FormEvent } from 'react';\nimport { LuBot, LuPlug, LuSend, LuTrash2, LuShieldCheck, LuExternalLink } from 'react-icons/lu';\nimport { PageHeader } from '../shell/Shell';\nimport { api } from '../services/telegram-api';\n\ntype BotInfo = { id: string; username?: string | null; first_name?: string | null; is_bot?: boolean };\ntype BotStatus = { connected: boolean; bot: BotInfo | null };\n\nexport function BotsScreen() {\n  const [status, setStatus] = useState<BotStatus>({ connected: false, bot: null });\n  const [token, setToken] = useState('');\n  const [chatId, setChatId] = useState('');\n  const [message, setMessage] = useState('');\n  const [busy, setBusy] = useState(false);\n  const [error, setError] = useState('');\n  const [notice, setNotice] = useState('');\n\n  const refresh = async () => {\n    try { setStatus(await api<BotStatus>('/telegram/bot/status')); }\n    catch (e) { setError(e instanceof Error ? e.message : 'Impossible de vérifier le bot.'); }\n  };\n  useEffect(() => { void refresh(); }, []);\n\n  const connect = async (e: FormEvent) => {\n    e.preventDefault(); setBusy(true); setError(''); setNotice('');\n    try {\n      const result = await api<{ connected: boolean; bot: BotInfo }>('/telegram/bot/connect', 'POST', { token: token.trim() });\n      setStatus({ connected: result.connected, bot: result.bot }); setToken('');\n      setNotice('Bot connecté et vérifié auprès de Telegram.');\n    } catch (e) { setError(e instanceof Error ? e.message : 'Connexion impossible.'); }\n    finally { setBusy(false); }\n  };\n\n  const send = async (e: FormEvent) => {\n    e.preventDefault(); setBusy(true); setError(''); setNotice('');\n    try {\n      await api('/telegram/bot/send', 'POST', { chat_id: chatId.trim(), text: message });\n      setNotice('Message envoyé par le bot.'); setMessage('');\n    } catch (e) { setError(e instanceof Error ? e.message : 'Envoi impossible.'); }\n    finally { setBusy(false); }\n  };\n\n  const disconnect = async () => {\n    setBusy(true); setError(''); setNotice('');\n    try { await api('/telegram/bot/disconnect', 'DELETE'); setStatus({ connected: false, bot: null }); setNotice('Bot déconnecté.'); }\n    catch (e) { setError(e instanceof Error ? e.message : 'Déconnexion impossible.'); }\n    finally { setBusy(false); }\n  };\n\n  return <>\n    <PageHeader eyebrow=\"Services Telegram\" title=\"Bots Telegram\" subtitle=\"Connectez un bot existant ou créez-en un avec BotFather, puis gérez-le depuis ORVYN.\" />\n    <section className=\"panel\">\n      <div className=\"panel-head\"><h2><LuBot size={18} /> Connexion du bot</h2><span className=\"panel-sub\">{status.connected ? 'Connecté' : 'Non connecté'}</span></div>\n      {status.connected && status.bot ? <div className=\"pad\">\n        <div className=\"bot-connected\"><LuShieldCheck size={22} /><div><strong>{status.bot.first_name || 'Bot Telegram'}</strong><span>@{status.bot.username || 'username indisponible'} · ID {status.bot.id}</span></div></div>\n        <button className=\"btn danger\" disabled={busy} onClick={() => void disconnect()}><LuTrash2 size={16} /> Déconnecter ce bot</button>\n      </div> : <form className=\"pad inv-form\" onSubmit={connect}>\n        <label className=\"field-label\">Token du bot</label>\n        <input className=\"text-input\" type=\"password\" autoComplete=\"off\" value={token} onChange={e => setToken(e.target.value)} placeholder=\"123456789:AA...\" required />\n        <p className=\"muted-text\">Le token est vérifié avec Telegram puis chiffré côté serveur. Il ne sera plus affiché après l’enregistrement.</p>\n        <button className=\"btn primary\" disabled={busy || !token.trim()}><LuPlug size={16} /> {busy ? 'Connexion…' : 'Connecter le bot'}</button>\n      </form>}\n    </section>\n\n    <section className=\"panel\">\n      <div className=\"panel-head\"><h2><LuSend size={18} /> Envoyer un message</h2></div>\n      <form className=\"pad inv-form\" onSubmit={send}>\n        <label className=\"field-label\">Chat ID ou @canal</label>\n        <input className=\"text-input\" value={chatId} onChange={e => setChatId(e.target.value)} placeholder=\"Ex. 123456789\" required disabled={!status.connected} />\n        <label className=\"field-label\">Message</label>\n        <textarea className=\"text-input\" rows={4} maxLength={4096} value={message} onChange={e => setMessage(e.target.value)} placeholder=\"Votre message…\" required disabled={!status.connected} />\n        <button className=\"btn primary\" disabled={busy || !status.connected || !chatId.trim() || !message.trim()}><LuSend size={16} /> Envoyer</button>\n        <p className=\"muted-text\">Le destinataire doit d’abord démarrer le bot avec /start. Pour écrire dans un canal, le bot doit y avoir les droits nécessaires.</p>\n      </form>\n    </section>\n\n    <section className=\"panel\">\n      <div className=\"panel-head\"><h2>Créer ton propre bot</h2></div>\n      <div className=\"pad\">\n        <ol className=\"bot-steps\">\n          <li>Ouvre <a href=\"https://t.me/BotFather\" target=\"_blank\" rel=\"noreferrer\">@BotFather <LuExternalLink size={13} /></a> dans Telegram.</li>\n          <li>Envoie <code>/newbot</code>, puis choisis un nom et un username se terminant par <code>bot</code>.</li>\n          <li>Copie le token fourni par BotFather et colle-le dans la section « Connexion du bot ».</li>\n        </ol>\n        <p className=\"muted-text\">ORVYN ne peut pas créer un bot à la place de BotFather. Ne partage jamais ton token dans une conversation ou un dépôt public.</p>\n      </div>\n    </section>\n    {error && <p className=\"form-error\" role=\"alert\">{error}</p>}\n    {notice && <p className=\"muted-text\" role=\"status\">{notice}</p>}\n  </>;\n}\n")


# Phase 10: restore the real Telegram groups flow and expose the Library on mobile.
# The packaged frontend is the source of truth for GitHub Pages; keep all changes here.
routes_path = p("src/shell/routes.ts")
routes_text = routes_path.read_text()
if "id: 'library'" not in routes_text:
    routes_text = routes_text.replace(
        "  { id: 'groups', path: '/groupes', label: 'Groupes Telegram', Icon: LuUsers, section: 'Suivi' },",
        "  { id: 'groups', path: '/groupes', label: 'Groupes Telegram', Icon: LuUsers, section: 'Suivi' },\n  { id: 'library', path: '/bibliotheque', label: 'Bibliothèque', Icon: LuBookOpen, section: 'Bibliothèque' },",
        1,
    )
routes_text = routes_text.replace(
    "LuCreditCard, LuBot } from 'react-icons/lu';",
    "LuCreditCard, LuBot, LuBookOpen } from 'react-icons/lu';",
    1,
)
routes_text = routes_text.replace(
    "export const MOBILE_TABS: RouteId[] = ['overview', 'dossiers', 'messages', 'bots'];",
    "export const MOBILE_TABS: RouteId[] = ['overview', 'dossiers', 'messages', 'library'];",
    1,
)
routes_path.write_text(routes_text)

app_path = p("src/App.tsx")
app_text = app_path.read_text()
if "import { LibraryPage } from './pages/Library';" not in app_text:
    app_text = app_text.replace(
        "import { GroupsPage } from './pages/Groups';",
        "import { GroupsPage } from './pages/Groups';\nimport { LibraryPage } from './pages/Library';",
        1,
    )
if "{route === 'library' && <LibraryPage />}" not in app_text:
    app_text = app_text.replace(
        "{route === 'groups' && <GroupsPage onConnect={connect} onOpenDossier={open} />}",
        "{route === 'groups' && <GroupsPage onConnect={connect} onOpenDossier={open} />}\n          {route === 'library' && <LibraryPage />}",
        1,
    )
app_path.write_text(app_text)

# The old context was deliberately stubbed, so the Library could never load its groups.
telegram_context = r'''import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Group } from '../services/telegram-api';

export type TgState = 'checking' | 'disconnected' | 'connected' | 'unreachable';

interface TelegramCtx {
  state: TgState;
  groups: Group[];
  groupsLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  loadGroups: (force?: boolean) => Promise<void>;
  disconnect: () => Promise<void>;
  lastSyncAt: string | null;
}

const Ctx = createContext<TelegramCtx | null>(null);

export function TelegramProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TgState>('checking');
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const loadGroups = useCallback(async (force = false) => {
    if (groupsLoading) return;
    if (!force && groups.length > 0) return;
    setGroupsLoading(true);
    setError(null);
    try {
      const result = await api<{ groups: Group[] }>('/telegram/groups');
      setGroups(Array.isArray(result.groups) ? result.groups : []);
      setLastSyncAt(new Date().toISOString());
      setState('connected');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Impossible de récupérer les groupes Telegram.';
      setError(message);
      if (/session|reconnect|401/i.test(message)) setState('disconnected');
      throw e;
    } finally {
      setGroupsLoading(false);
    }
  }, [groupsLoading, groups.length]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const result = await api<{ connected: boolean }>('/telegram/status');
      setState(result.connected ? 'connected' : 'disconnected');
      if (!result.connected) {
        setGroups([]);
        setLastSyncAt(null);
      }
    } catch (e) {
      setState('unreachable');
      setError(e instanceof Error ? e.message : 'Serveur indisponible.');
    }
  }, []);

  const disconnect = useCallback(async () => {
    await api('/telegram/disconnect', 'DELETE');
    setGroups([]);
    setLastSyncAt(null);
    setState('disconnected');
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo(() => ({
    state, groups, groupsLoading, error, refresh, loadGroups, disconnect, lastSyncAt,
  }), [state, groups, groupsLoading, error, refresh, loadGroups, disconnect, lastSyncAt]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTelegram(): TelegramCtx {
  const context = useContext(Ctx);
  if (!context) throw new Error('useTelegram doit être utilisé dans <TelegramProvider>');
  return context;
}
'''
p("src/telegram/TelegramContext.tsx").write_text(telegram_context)

library_page = r'''import { useEffect, useMemo, useState } from 'react';
import { LuBookOpen, LuFolderPlus, LuHeart, LuRefreshCw, LuUsers, LuTrash2, LuArrowRight } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { EmptyState, Spinner } from '../components/ui';
import { useLibrary } from '../store/library';
import { useTelegram } from '../telegram/TelegramContext';

export function LibraryPage({ onOpenGroups }: { onOpenGroups: () => void }) {
  const { groups, groupsLoading, error, loadGroups } = useTelegram();
  const { favorites, collections, isFavorite, toggleFavorite, createCollection, deleteCollection, toggleInCollection } = useLibrary();
  const [name, setName] = useState('');
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => { void loadGroups().catch(() => undefined); }, [loadGroups]);

  const favoriteGroups = useMemo(() => groups.filter(group => favorites.includes(group.id)), [groups, favorites]);
  const activeCollection = collections.find(collection => collection.id === selectedCollection) || null;
  const create = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const item = createCollection(name.trim());
    setSelectedCollection(item.id);
    setName('');
    setNotice('Collection créée sur cet appareil.');
  };

  return <>
    <PageHeader eyebrow="Espace personnel" title="Bibliothèque" subtitle="Retrouvez vos groupes favoris et organisez-les dans vos collections privées." actions={<button className="btn ghost" onClick={() => void loadGroups(true)} disabled={groupsLoading}><LuRefreshCw size={16}/> Actualiser</button>} />
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="muted-text" role="status">{notice}</p>}
    <section className="panel">
      <div className="panel-head"><h2><LuHeart size={18}/> Groupes favoris</h2><span className="panel-sub">{favorites.length}</span></div>
      {groupsLoading && !groups.length ? <div className="pad"><Spinner/> Chargement des groupes Telegram…</div> :
        favoriteGroups.length ? <ul className="rows">{favoriteGroups.map(group => <li key={group.id}><span className="mini-icon k-observation"><LuUsers size={16}/></span><span className="rows-main"><strong>{group.title}</strong><small>{group.username ? '@' + group.username : 'Groupe privé'}</small></span><button className="icon-btn" onClick={() => toggleFavorite(group.id)} aria-label="Retirer des favoris"><LuHeart size={16}/></button></li>)}</ul> :
        <EmptyState icon={LuHeart} title="Aucun favori pour le moment" text="Ouvrez Groupes Telegram et appuyez sur le cœur d’un groupe pour l’ajouter ici." action={<button className="btn ghost" onClick={onOpenGroups}>Voir mes groupes <LuArrowRight size={15}/></button>}/>}
    </section>
    <section className="panel">
      <div className="panel-head"><h2><LuBookOpen size={18}/> Mes collections</h2><span className="panel-sub">{collections.length}</span></div>
      <form className="pad inv-form" onSubmit={create}>
        <label className="input-wrap"><input value={name} onChange={event => setName(event.target.value)} placeholder="Nom de la nouvelle collection…" maxLength={60}/></label>
        <button className="btn primary" disabled={!name.trim()}><LuFolderPlus size={16}/> Créer une collection</button>
      </form>
      {!collections.length ? <EmptyState icon={LuBookOpen} title="Votre bibliothèque est vide" text="Créez une collection pour classer vos groupes Telegram."/> :
        <div className="pad library-collections">{collections.map(collection => <article className="panel library-collection" key={collection.id}>
          <div className="panel-head"><button className="link-btn" onClick={() => setSelectedCollection(collection.id)}><strong>{collection.name}</strong> · {collection.groupIds.length} groupe(s)</button><button className="icon-btn" onClick={() => { deleteCollection(collection.id); if (selectedCollection === collection.id) setSelectedCollection(null); }} aria-label="Supprimer la collection"><LuTrash2 size={16}/></button></div>
          {selectedCollection === collection.id && <div className="pad">
            {groups.map(group => <label className="library-check" key={group.id}><input type="checkbox" checked={collection.groupIds.includes(group.id)} onChange={() => toggleInCollection(collection.id, group.id)}/><span>{group.title}</span></label>)}
            {!groups.length && <p className="muted-text">Aucun groupe chargé. Actualisez les groupes Telegram.</p>}
          </div>}
        </article>)}</div>}
    </section>
    <section className="panel">
      <div className="panel-head"><h2><LuUsers size={18}/> Accès rapide</h2></div>
      <div className="pad"><p className="muted-text">La Bibliothèque conserve vos favoris et collections sur cet appareil, dans votre espace utilisateur. Les messages Telegram restent consultés depuis l’écran Groupes.</p><button className="btn secondary" onClick={onOpenGroups}>Ouvrir Groupes Telegram <LuArrowRight size={15}/></button></div>
    </section>
  </>;
}
'''
p("src/pages/Library.tsx").write_text(library_page)

# Group cards remain single-click targets; favorites are managed from the Library where supported.

# Keep the packaged API's group enumeration unbounded and include basic groups + megagroups,
# but never broadcast channels.
backend_path = p("backend/main.py")
backend_text = backend_path.read_text()
backend_text = backend_text.replace("from telethon import TelegramClient", "from telethon import TelegramClient\nfrom telethon.tl import types", 1)
backend_text = backend_text.replace("async for dialog in client.iter_dialogs():", "async for dialog in client.iter_dialogs(limit=None):", 1)
old_filter = '            if getattr(entity, "megagroup", False) or getattr(entity, "broadcast", False):'
new_filter = '            if isinstance(entity, types.Chat) or (isinstance(entity, types.Channel) and (getattr(entity, "megagroup", False) or getattr(entity, "gigagroup", False))):'
backend_text = backend_text.replace(old_filter, new_filter, 1)
backend_text = backend_text.replace('"kind": "channel" if getattr(entity, "broadcast", False) else "group",', '"kind": "group",', 1)
backend_path.write_text(backend_text)

print("ORVYN mobile Library and Telegram groups flow restored")

# Ensure the new mobile Library route is part of the RouteId type union.
routes_path = p("src/shell/routes.ts")
routes_text = routes_path.read_text()
routes_text = routes_text.replace("'history' | 'account' | 'usage' | 'settings' | 'help' | 'bots';", "'history' | 'account' | 'usage' | 'settings' | 'help' | 'bots' | 'library';", 1)
routes_path.write_text(routes_text)


# Phase 11: publish the real Telegram export Resources panel in the mobile Library route.
p("src/pages/Resources.tsx").write_text("import { useCallback, useEffect, useState, type ChangeEvent } from 'react';\nimport { LuUpload, LuFileJson, LuSearch, LuTrash2, LuRefreshCw, LuMessageSquare, LuHardDrive, LuShieldCheck } from 'react-icons/lu';\nimport { PageHeader } from '../shell/Shell';\nimport { API_URL } from '../services/telegram-api';\nimport { supabase } from '../lib/supabase';\n\ntype Resource = { id: string; filename: string; size_bytes: number; message_count: number; imported_at: string; status: string };\ntype Message = { message_id: string | null; author_id: string | null; author: string | null; date: string | null; text: string; chat: string | null; reply_to: string | null };\n\nasync function request<T>(path: string, init?: RequestInit): Promise<T> {\n  const { data, error } = await supabase.auth.getSession();\n  if (error || !data.session?.access_token) throw new Error('Session ORVYN expirée. Reconnecte-toi.');\n  const response = await fetch(API_URL + path, { ...init, headers: { Authorization: 'Bearer ' + data.session.access_token, ...(init?.headers || {}) } });\n  const payload = await response.json().catch(() => ({}));\n  if (!response.ok) throw new Error(payload.detail || 'Une erreur est survenue.');\n  return payload as T;\n}\nconst sizeLabel = (n: number) => n < 1024 * 1024 ? (n / 1024).toFixed(0) + ' Ko' : (n / 1024 / 1024).toFixed(1) + ' Mo';\n\nexport function ResourcesPage() {\n  const [items, setItems] = useState<Resource[]>([]);\n  const [selected, setSelected] = useState<string | null>(null);\n  const [messages, setMessages] = useState<Message[]>([]);\n  const [total, setTotal] = useState(0);\n  const [query, setQuery] = useState('');\n  const [author, setAuthor] = useState('');\n  const [busy, setBusy] = useState(false);\n  const [error, setError] = useState<string | null>(null);\n  const [notice, setNotice] = useState<string | null>(null);\n\n  const refresh = useCallback(async () => {\n    const data = await request<{ resources: Resource[] }>('/resources');\n    setItems(data.resources);\n    if (selected && !data.resources.some((r) => r.id === selected)) setSelected(null);\n  }, [selected]);\n\n  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);\n\n  const search = async (id = selected) => {\n    if (!id) return;\n    setBusy(true); setError(null);\n    try {\n      const params = new URLSearchParams({ q: query, author, limit: '50' });\n      const data = await request<{ total: number; messages: Message[] }>(`/resources/${id}/messages?${params}`);\n      setMessages(data.messages); setTotal(data.total);\n    } catch (e) { setError(e instanceof Error ? e.message : 'Recherche impossible.'); }\n    finally { setBusy(false); }\n  };\n\n  const upload = async (event: ChangeEvent<HTMLInputElement>) => {\n    const file = event.target.files?.[0];\n    event.target.value = '';\n    if (!file) return;\n    setBusy(true); setError(null); setNotice('Import et indexation en cours…');\n    try {\n      const body = new FormData(); body.append('file', file);\n      const data = await request<{ id: string; message_count: number; filename: string }>('/resources', { method: 'POST', body });\n      await refresh(); setSelected(data.id); setQuery(''); setAuthor('');\n      setNotice(`${data.message_count.toLocaleString('fr-FR')} messages indexés depuis ${data.filename}.`);\n      setMessages([]); setTotal(0);\n    } catch (e) { setNotice(null); setError(e instanceof Error ? e.message : 'Import impossible.'); }\n    finally { setBusy(false); }\n  };\n\n  const remove = async (resource: Resource) => {\n    if (!window.confirm(`Supprimer « ${resource.filename} », son fichier original et tous ses messages indexés ?`)) return;\n    setBusy(true); setError(null);\n    try { await request(`/resources/${resource.id}`, { method: 'DELETE' }); if (selected === resource.id) { setSelected(null); setMessages([]); setTotal(0); } await refresh(); setNotice('Ressource et index supprimés.'); }\n    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible.'); }\n    finally { setBusy(false); }\n  };\n\n  const active = items.find((r) => r.id === selected);\n  return <div className=\"resources-page\">\n    <PageHeader eyebrow=\"Bibliothèque privée\" title=\"Ressources\" subtitle=\"Importe tes exports Telegram pour les rechercher et les analyser sans les renvoyer à chaque enquête.\"\n      actions={<label className=\"btn primary resource-upload\"><LuUpload size={17}/> Importer un export<input type=\"file\" accept=\".json,.zip,application/json,application/zip\" onChange={upload} disabled={busy}/></label>} />\n    <div className=\"resource-assurance\"><LuShieldCheck size={18}/><span>Ressources isolées par compte ORVYN. Le fichier original est conservé sur le stockage serveur privé jusqu’à sa suppression.</span></div>\n    {notice && <div className=\"resource-notice\">{notice}</div>}\n    {error && <div className=\"resource-error\">{error}</div>}\n    <section className=\"panel resource-library\">\n      <div className=\"panel-head\"><h2><LuHardDrive size={18}/> Bibliothèque d’exports</h2><button className=\"icon-btn\" onClick={() => refresh().catch(e => setError(e.message))} aria-label=\"Actualiser\"><LuRefreshCw size={16}/></button></div>\n      {items.length === 0 ? <div className=\"resource-empty\"><LuFileJson size={32}/><strong>Aucune ressource importée</strong><p>Ajoute un export JSON Telegram ou un ZIP contenant result.json. Taille maximale : 250 Mo.</p></div> :\n        <div className=\"resource-list\">{items.map((r) => <div className={`resource-row ${selected === r.id ? 'active' : ''}`} key={r.id}>\n          <button className=\"resource-main\" onClick={() => { setSelected(r.id); setMessages([]); setTotal(0); }}>\n            <span className=\"resource-file\"><LuFileJson size={20}/></span><span className=\"resource-meta\"><strong>{r.filename}</strong><small>{sizeLabel(r.size_bytes)} · {r.message_count.toLocaleString('fr-FR')} messages · {new Date(r.imported_at).toLocaleDateString('fr-FR')}</small></span>\n          </button>\n          <button className=\"icon-btn resource-delete\" onClick={() => remove(r)} aria-label=\"Supprimer la ressource\"><LuTrash2 size={17}/></button>\n        </div>)}</div>}\n    </section>\n    {active && <section className=\"panel resource-explorer\">\n      <div className=\"panel-head\"><h2><LuMessageSquare size={18}/> Explorer les messages</h2><span className=\"panel-sub\">{total.toLocaleString('fr-FR')} résultat(s)</span></div>\n      <form className=\"resource-search\" onSubmit={(e) => { e.preventDefault(); search(); }}>\n        <label className=\"input-wrap\"><LuSearch size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder=\"Mot-clé dans le message\"/></label>\n        <input className=\"resource-author\" value={author} onChange={e => setAuthor(e.target.value)} placeholder=\"Auteur ou identifiant\"/>\n        <button className=\"btn primary\" disabled={busy}><LuSearch size={16}/> Rechercher</button>\n      </form>\n      {messages.length === 0 ? <p className=\"resource-hint\">Lance une recherche pour afficher les messages indexés. Les identifiants d’auteur ne sont affichés que lorsqu’ils existent dans l’export.</p> :\n        <div className=\"resource-messages\">{messages.map((m, i) => <article className=\"resource-message\" key={m.message_id || i}>\n          <div><strong>{m.author || 'Auteur non renseigné'}</strong><small>{m.author_id ? 'ID : ' + m.author_id : 'Identifiant auteur absent'} · {m.date || 'Date absente'}{m.chat ? ' · ' + m.chat : ''}</small></div>\n          <p>{m.text || '[Message sans texte]'}</p>{m.reply_to && <small>Réponse au message {m.reply_to}</small>}\n        </article>)}</div>}\n    </section>}\n    <p className=\"foot-note\">Les résultats reflètent uniquement les données présentes dans l’export. L’indexation ne permet pas de connaître les visiteurs d’un profil Telegram ni de reconstituer les messages absents.</p>\n  </div>;\n}\n")
p("src/pages/Library.tsx").write_text("export { ResourcesPage as LibraryPage } from './Resources';")


# Phase 12: make Resources reachable from the Account screen as well as the mobile tab.
account_path = p("src/pages/Account.tsx")
account_text = account_path.read_text()
account_text = account_text.replace(
    "import { useState } from 'react';",
    "import { useEffect, useState } from 'react';",
    1,
)
account_text = account_text.replace(
    "LuDownload, LuPlug, LuTriangleAlert",
    "LuDownload, LuPlug, LuTriangleAlert, LuHardDrive",
    1,
)
if "title=\"Bibliothèque et ressources\"" not in account_text:
    account_text = account_text.replace(
        '        <Card icon={LuSlidersHorizontal} title="Préférences">',
        '''        <Card icon={LuHardDrive} title="Bibliothèque et ressources">
          <p className="muted-text">Importez vos exports Telegram, retrouvez vos fichiers et recherchez dans les messages indexés depuis votre espace privé.</p>
          <div className="row-actions start"><button className="btn ghost" onClick={() => go('library')}>Ouvrir la Bibliothèque</button></div>
        </Card>

        <Card icon={LuSlidersHorizontal} title="Préférences">''',
        1,
    )
if "useEffect(() => { if (tg.state === 'connected'" not in account_text:
    account_text = account_text.replace(
        "  const provider = (user.app_metadata?.provider as string | undefined) ?? 'inconnu';",
        "  const provider = (user.app_metadata?.provider as string | undefined) ?? 'inconnu';\n  useEffect(() => { if (tg.state === 'connected' && tg.groups.length === 0) void tg.loadGroups().catch(() => undefined); }, [tg.state]);",
        1,
    )
account_path.write_text(account_text)

# Group cards remain single-click targets; no nested action buttons are injected.



print("ORVYN account Resources entry added")

# Phase 13: expose the Suivi section in the mobile More menu so Groupes Telegram is reachable.
shell_path = p("src/shell/Shell.tsx")
shell_text = shell_path.read_text()
shell_text = shell_text.replace(
    "const SECTIONS = ['Espace', 'Bibliothèque', 'Analyse', 'Compte'];",
    "const SECTIONS = ['Espace', 'Suivi', 'Bibliothèque', 'Analyse', 'Compte'];",
    1,
)
shell_path.write_text(shell_text)


# Phase 14: large mobile export uploads with real progress and background indexing.
resources_path = p("src/pages/Resources.tsx")
resources_text = resources_path.read_text()
upload_start = resources_text.index("  const upload = async")
upload_end = resources_text.index("\n\n  const remove", upload_start)
new_upload = """  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 250 * 1024 * 1024) { setError('Fichier trop volumineux (limite : 250 Mo).'); return; }
    setBusy(true); setError(null); setNotice(null); setUploadProgress({ sent: 0, total: file.size });
    try {
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error || !sessionResult.data.session?.access_token) throw new Error('Session ORVYN expirée. Reconnecte-toi.');
      const body = new FormData(); body.append('file', file);
      const result = await new Promise<{ id: string; filename: string; status: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', API_URL + '/resources');
        xhr.setRequestHeader('Authorization', 'Bearer ' + sessionResult.data.session!.access_token);
        xhr.upload.onprogress = (progress) => { if (progress.lengthComputable) setUploadProgress({ sent: progress.loaded, total: progress.total }); };
        xhr.onerror = () => reject(new Error('Connexion interrompue pendant l’envoi. Le fichier n’a pas été confirmé par le serveur.'));
        xhr.onload = () => {
          try {
            const payload = JSON.parse(xhr.responseText || '{}');
            if (xhr.status < 200 || xhr.status >= 300) reject(new Error(payload.detail || 'Échec de l’import.'));
            else resolve(payload);
          } catch { reject(new Error('Réponse serveur illisible.')); }
        };
        xhr.send(body);
      });
      setUploadProgress({ sent: file.size, total: file.size });
      await refresh(); setSelected(result.id); setQuery(''); setAuthor(''); setMessages([]); setTotal(0);
      setNotice('Fichier reçu. Son indexation continue sur le serveur : tu peux quitter cette page et revenir plus tard.');
    } catch (e) { setNotice(null); setError(e instanceof Error ? e.message : 'Import impossible.'); }
    finally { setBusy(false); setUploadProgress(null); }
  };"""
resources_text = resources_text[:upload_start] + new_upload + resources_text[upload_end:]
resources_text = resources_text.replace("  const [busy, setBusy] = useState(false);", "  const [busy, setBusy] = useState(false);\n  const [uploadProgress, setUploadProgress] = useState<{ sent: number; total: number } | null>(null);", 1)
resources_text = resources_text.replace("  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);", "  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);\n  useEffect(() => { if (!items.some((item) => item.status === 'indexing')) return; const timer = window.setInterval(() => { refresh().catch(() => undefined); }, 2000); return () => window.clearInterval(timer); }, [items, refresh]);", 1)
resources_text = resources_text.replace("    {notice && <div className=\"resource-notice\">{notice}</div>}", "    {uploadProgress && <div className=\"resource-upload-progress\"><div className=\"resource-progress-head\"><strong>Envoi vers ORVYN</strong><span>{sizeLabel(uploadProgress.sent)} / {sizeLabel(uploadProgress.total)} · {Math.round(uploadProgress.total ? uploadProgress.sent / uploadProgress.total * 100 : 0)}%</span></div><div className=\"resource-progress-track\"><span style={{ width: (uploadProgress.total ? uploadProgress.sent / uploadProgress.total * 100 : 0) + '%' }}/></div><small>Garde cette page ouverte jusqu’à la fin de l’envoi.</small></div>}\n    {notice && <div className=\"resource-notice\">{notice}</div>}", 1)
resources_text = resources_text.replace("{sizeLabel(r.size_bytes)} · {r.message_count.toLocaleString('fr-FR')} messages · {new Date(r.imported_at).toLocaleDateString('fr-FR')}", "{sizeLabel(r.size_bytes)} · {r.status === 'indexing' ? 'Indexation en cours…' : r.status === 'failed' ? 'Échec de l’indexation' : r.message_count.toLocaleString('fr-FR') + ' messages'} · {new Date(r.imported_at).toLocaleDateString('fr-FR')}", 1)
resources_text = resources_text.replace("    {active && <section className=\"panel resource-explorer\">", "    {active?.status === 'indexing' && <div className=\"resource-notice\">Indexation en cours sur le serveur. Tu peux revenir plus tard ; cette opération ne dépend plus de la page.</div>}\n    {active?.status === 'ready' && <section className=\"panel resource-explorer\">", 1)
resources_path.write_text(resources_text)

styles_path = p("src/styles.css")
with styles_path.open("a") as styles:
    styles.write("""
.resource-upload-progress{margin:0 0 14px;padding:14px 15px;border:1px solid var(--line-2);border-radius:13px;background:var(--panel)}
.resource-progress-head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:9px;font-size:12px}
.resource-progress-head span,.resource-upload-progress small{color:var(--text-3)}
.resource-progress-track{height:9px;overflow:hidden;border-radius:99px;background:var(--bg-2);border:1px solid var(--line)}
.resource-progress-track span{display:block;height:100%;border-radius:99px;background:var(--accent);transition:width .12s linear}
.resource-upload-progress small{display:block;margin-top:8px;font-size:11px}
""")


# Phase 15: fix mobile Library layout (native file picker leaking into the button and clipped empty state).
styles_path = p("src/styles.css")
with styles_path.open("a") as styles:
    styles.write("""
/* Mobile repair: Resources / Library */
.resources-page,.resources-page *{box-sizing:border-box;min-width:0}
.resources-page{width:100%;max-width:100%;overflow-x:hidden}
.resources-page .resource-upload{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;max-width:100%;min-height:54px;padding:14px 18px;white-space:normal;text-align:center;line-height:1.35;overflow:hidden}
.resources-page .resource-upload input[type=file]{display:none}
.resources-page .resource-library{width:100%;max-width:100%;overflow:hidden}
.resources-page .resource-empty{width:100%;max-width:100%;min-height:0;padding:28px 18px;overflow-wrap:anywhere}
.resources-page .resource-empty strong{width:100%;overflow-wrap:anywhere}
.resources-page .resource-empty p{width:100%;max-width:100%;margin:0;overflow-wrap:anywhere;word-break:normal;line-height:1.55}
.resources-page .panel-head{gap:10px;flex-wrap:wrap}
.resources-page .resource-assurance{width:100%;max-width:100%;overflow-wrap:anywhere}
@media(max-width:680px){
 .resources-page .resource-upload{font-size:14px}
 .resources-page .resource-empty{padding:24px 14px}
 .resources-page .resource-empty p{font-size:13px}
 .resources-page .resource-library{margin-top:14px}
}
""")


# Phase 16: resumable, 4 MiB chunked uploads. The server retains completed chunks if mobile networking drops.
resources_path = p("src/pages/Resources.tsx")
resources_text = resources_path.read_text()
upload_start = resources_text.index("  const upload = async")
upload_end = resources_text.index("\n\n  const remove", upload_start)
new_upload = """  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 250 * 1024 * 1024) { setError('Fichier trop volumineux (limite : 250 Mo).'); return; }
    setBusy(true); setError(null); setNotice(null); setUploadProgress({ sent: 0, total: file.size });
    try {
      const listing = await request<{ uploads: Array<{ upload_id: string; filename: string; size_bytes: number; last_modified: number; chunk_size: number; uploaded_chunks: number[] }> }>('/resources/uploads');
      let session = listing.uploads.find((item) => item.filename === file.name && item.size_bytes === file.size && item.last_modified === file.lastModified);
      if (!session) {
        session = await request<{ upload_id: string; chunk_size: number; uploaded_chunks: number[] }>('/resources/uploads', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, size_bytes: file.size, last_modified: file.lastModified }),
        }).then((item) => ({ ...item, filename: file.name, size_bytes: file.size, last_modified: file.lastModified }));
      }
      if (!session) throw new Error('Impossible de créer la session de reprise.');
      const activeSession = session;
      const chunkSize = activeSession.chunk_size;
      const totalChunks = Math.ceil(file.size / chunkSize);
      const completed = new Set(activeSession.uploaded_chunks);
      let sentBytes = [...completed].reduce((sum, index) => sum + Math.min(chunkSize, file.size - index * chunkSize), 0);
      setUploadProgress({ sent: sentBytes, total: file.size });
      for (let index = 0; index < totalChunks; index++) {
        if (completed.has(index)) continue;
        const chunk = file.slice(index * chunkSize, Math.min(file.size, (index + 1) * chunkSize));
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('PUT', API_URL + '/resources/uploads/' + activeSession.upload_id + '/chunks/' + index);
          void supabase.auth.getSession().then(({ data, error }) => {
            if (error || !data.session?.access_token) { reject(new Error('Session ORVYN expirée. Reconnecte-toi.')); return; }
            xhr.setRequestHeader('Authorization', 'Bearer ' + data.session.access_token);
            xhr.setRequestHeader('Content-Type', 'application/octet-stream');
            xhr.upload.onprogress = (progress) => { if (progress.lengthComputable) setUploadProgress({ sent: sentBytes + progress.loaded, total: file.size }); };
            xhr.onerror = () => reject(new Error('Connexion interrompue. Les blocs déjà envoyés sont conservés ; sélectionne à nouveau le même fichier pour reprendre.'));
            xhr.onload = () => {
              if (xhr.status >= 200 && xhr.status < 300) resolve();
              else { let message = 'Échec de l’envoi du bloc ' + (index + 1) + '.'; try { message = JSON.parse(xhr.responseText).detail || message; } catch {} reject(new Error(message)); }
            };
            xhr.send(chunk);
          }).catch(reject);
        });
        completed.add(index); sentBytes += chunk.size;
        setUploadProgress({ sent: sentBytes, total: file.size });
      }
      const result = await request<{ id: string; filename: string; status: string }>('/resources/uploads/' + activeSession.upload_id + '/complete', { method: 'POST' });
      setUploadProgress({ sent: file.size, total: file.size });
      await refresh(); setSelected(result.id); setQuery(''); setAuthor(''); setMessages([]); setTotal(0);
      setNotice('Fichier reçu. Son indexation continue sur le serveur. Tu peux quitter cette page et revenir plus tard.');
    } catch (e) {
      setNotice('Les blocs déjà envoyés sont conservés. Pour reprendre, sélectionne à nouveau exactement le même fichier.');
      setError(e instanceof Error ? e.message : 'Import impossible.');
    } finally { setBusy(false); setUploadProgress(null); }
  };"""
resources_text = resources_text[:upload_start] + new_upload + resources_text[upload_end:]
resources_text = resources_text.replace("Garde cette page ouverte jusqu’à la fin de l’envoi.", "Les blocs envoyés sont sauvegardés. Si la connexion coupe, sélectionne à nouveau le même fichier pour reprendre.")
resources_path.write_text(resources_text)


# Phase 17: Telegram resource imports are JSON/HTML only (ZIP is deliberately unsupported).
resources_path = p("src/pages/Resources.tsx")
resources_text = resources_path.read_text()
resources_text = resources_text.replace('accept=".json,.zip,application/json,application/zip"', 'accept=".json,.html,.htm,application/json,text/html"')
resources_text = resources_text.replace('Ajoute un export JSON Telegram ou un ZIP contenant result.json. Taille maximale : 250 Mo.', 'Ajoute un export Telegram JSON ou HTML. Taille maximale : 250 Mo.')
resources_path.write_text(resources_text)


# Phase 18: Ship the latest resource library UI (failure details + retry) into the actual Pages bundle.
resources_source = p("src/pages/Resources.tsx")
resources_target = p("dist/Resources.tsx")
resources_target.parent.mkdir(parents=True, exist_ok=True)
resources_target.write_text(resources_source.read_text())


# Phase 19: restore Telegram ZIP archive imports alongside JSON and HTML.
resources_path = p("src/pages/Resources.tsx")
resources_text = resources_path.read_text()
resources_text = resources_text.replace('accept=".json,.html,.htm,application/json,text/html"', 'accept=".zip,.json,.html,.htm,application/zip,application/json,text/html"')
resources_text = resources_text.replace('Ajoute un export Telegram JSON ou HTML. Taille maximale : 250 Mo.', 'Ajoute un export Telegram ZIP, JSON ou HTML. Les ZIP sont ouverts puis leurs messages sont indexés.')
resources_path.write_text(resources_text)


# Phase 20: refreshed archive library, indexing activity and upload ETA.
styles_path = p("src/styles.css")
with styles_path.open("a") as styles:
    styles.write("""
/* ORVYN archive library refresh */
.resource-library { overflow:hidden; }
.resource-library-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; padding:22px var(--pad) 16px; }
.resource-library-heading h2 { display:flex; align-items:center; gap:9px; margin:5px 0 6px; font-size:18px; letter-spacing:-.025em; }
.resource-library-heading h2 svg { color:var(--accent-2); }
.resource-library-heading p { max-width:520px; margin:0; color:var(--text-3); font-size:12.5px; line-height:1.5; }
.resource-kicker { color:var(--accent-2); font-size:9px; font-weight:800; letter-spacing:.16em; }
.resource-overview { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:9px; padding:0 var(--pad) 16px; }
.resource-overview > div { display:grid; gap:4px; min-width:0; padding:12px; border:1px solid var(--line); border-radius:13px; background:var(--bg-2); }
.resource-overview strong { font-size:18px; letter-spacing:-.03em; font-variant-numeric:tabular-nums; }
.resource-overview span { color:var(--text-3); font-size:10.5px; line-height:1.3; }
.resource-library-search { display:flex; align-items:center; gap:9px; height:43px; margin:0 var(--pad) 12px; padding:0 12px; border:1px solid var(--line-2); border-radius:12px; background:var(--bg-2); color:var(--text-3); }
.resource-library-search:focus-within { border-color:var(--accent); }
.resource-library-search input { width:100%; min-width:0; border:0; outline:0; background:transparent; color:var(--text); font-size:12.5px; }
.resource-list { display:grid; gap:7px; padding:4px var(--pad) 16px; }
.resource-row { min-width:0; padding:11px; border:1px solid var(--line); border-radius:15px; background:var(--panel-2); transition:border-color .2s,background .2s,transform .2s; }
.resource-row:hover { border-color:var(--line-2); transform:translateY(-1px); }
.resource-row.active { background:var(--accent-soft); border-color:rgba(139,123,255,.38); }
.resource-main { gap:13px; }
.resource-file { width:44px; height:44px; border:1px solid var(--line); }
.resource-meta { flex:1; gap:6px; }
.resource-meta strong { font-size:13px; line-height:1.4; }
.resource-status { width:max-content; max-width:100%; padding:4px 8px; border-radius:999px; font-size:9px; font-weight:750; letter-spacing:.025em; }
.resource-status-ready { color:var(--green); background:rgba(62,207,154,.1); }
.resource-status-indexing { color:var(--accent-2); background:var(--accent-soft); }
.resource-status-failed { color:#f6a39d; background:rgba(239,106,98,.1); }
.resource-index-progress { display:block; height:6px; overflow:hidden; border-radius:99px; background:var(--bg-2); border:1px solid var(--line); }
.resource-index-progress-fill { display:block; width:38%; height:100%; border-radius:99px; background:var(--accent); animation:resourceProgress 1.6s ease-in-out infinite; }
@keyframes resourceProgress { 0% { transform:translateX(-110%); } 100% { transform:translateX(290%); } }
.resource-progress-phase { color:var(--text-2)!important; }
.resource-empty-compact { min-height:120px; }
.resource-upload-eta { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:5px 12px; margin:9px 0 3px; }
.resource-upload-eta strong { color:var(--accent-2); font-size:12px; }
.resource-upload-eta small { margin:0; font-size:10.5px; }
@media(max-width:600px) {
 .resource-library-heading { padding:18px 15px 14px; }
 .resource-overview { grid-template-columns:repeat(2,minmax(0,1fr)); padding:0 15px 14px; }
 .resource-library-search { margin-left:15px; margin-right:15px; }
 .resource-list { padding-left:10px; padding-right:10px; }
 .resource-row { padding:9px 7px; gap:6px; }
 .resource-main { gap:9px; }
 .resource-file { width:38px; height:38px; }
 .resource-meta strong { font-size:12px; }
 .resource-upload-eta { align-items:flex-start; flex-direction:column; }
}
""")


# Phase 21: keep the legacy packaged account model compatible with the maintained type.
store_path = p("src/store/store.tsx")
store_text = store_path.read_text()
if "authoredPosts:" not in store_text and "posts: []," in store_text:
    store_text = store_text.replace(
        "posts: [],",
        "posts: []," + chr(10) + "        authoredPosts: []," + chr(10) + "        profileSnapshots: []," + chr(10) + "        profileFlags: null," + chr(10) + "        photoId: null,",
        1,
    )
    store_path.write_text(store_text)
