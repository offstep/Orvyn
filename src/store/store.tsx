import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Database, Evidence, LogEntry, Post, ProfileSnapshot, TgAccount, TimelineEvent } from '../types';
import type { OrvynRepository } from '../services/repository';
import { caseNumber, uid } from '../lib';

interface Store {
  ready: boolean;
  db: Database;
  addAccount: (username: string) => TgAccount;
  removeAccount: (id: string) => void;
  clearAll: () => void;
  markViewed: (id: string) => void;
  addEvidence: (id: string, e: Omit<Evidence, 'id' | 'collectedAt'>) => void;
  addTimelineEvent: (id: string, e: Pick<TimelineEvent, 'title' | 'detail' | 'at'>) => void;
  applyCollectedPosts: (id: string, posts: Post[], profile: { title: string | null; description: string | null }) => void;
  applyAuthoredPosts: (id: string, posts: Post[]) => void;
  applyProfileSnapshot: (id: string, profile: {id:string;username:string;display_name:string|null;bio:string|null;verified:boolean;scam:boolean;fake:boolean;bot:boolean;deleted:boolean;photo_available:boolean;photo_id:string|null;observed_at:string;profile_url:string}) => void;
}

const empty: Database = { version: 1, counter: 0, accounts: [], log: [] };
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ repository, children }: { repository: OrvynRepository; children: ReactNode }) {
  const [db, setDb] = useState<Database>(empty);
  const [ready, setReady] = useState(false);
  const dbRef = useRef(db);
  dbRef.current = db;

  useEffect(() => {
    // Petit délai volontaire : laisse voir les skeleton loaders (le vrai backend sera asynchrone).
    Promise.all([repository.load(), new Promise((r) => setTimeout(r, 650))]).then(([loaded]) => {
      setDb(loaded);
      setReady(true);
    });
  }, [repository]);

  const commit = useCallback(
    (next: Database) => {
      setDb(next);
      void repository.save(next);
    },
    [repository],
  );

  const log = (accountId: string | null, kind: LogEntry['kind'], title: string, detail: string | null, source: string): LogEntry => ({
    id: uid('log'),
    accountId,
    kind,
    title,
    detail,
    at: new Date().toISOString(),
    source,
  });

  const addAccount = useCallback(
    (username: string): TgAccount => {
      const cur = dbRef.current;
      const now = new Date().toISOString();
      const counter = cur.counter + 1;
      const account: TgAccount = {
        id: crypto.randomUUID(),
        caseNo: caseNumber(counter),
        username,
        telegramId: null,
        displayName: null,
        bio: null,
        avatarUrl: null,
        addedAt: now,
        openedAt: now,
        lastViewedAt: null,
        status: 'ouvert',
        links: [],
        posts: [],
        authoredPosts: [],
        mentions: [],
        profileChanges: [],
        profileSnapshots: [],
        profileFlags: null,
        photoId: null,
        timeline: [{ id: uid('t'), at: now, observedAt: now, title: 'Compte enregistré dans ORVYN', detail: 'Aucune donnée collectée pour le moment.', source: 'Saisie analyste' }],
        evidence: [],
        analysis: null,
      };
      commit({
        ...cur,
        counter,
        accounts: [account, ...cur.accounts],
        log: [log(account.id, 'systeme', 'Compte enregistré', `@${username} ajouté — dossier ${account.caseNo} ouvert.`, 'Saisie analyste'), ...cur.log],
      });
      return account;
    },
    [commit],
  );

  const removeAccount = useCallback(
    (id: string) => {
      const cur = dbRef.current;
      const acc = cur.accounts.find((a) => a.id === id);
      if (!acc) return;
      commit({
        ...cur,
        accounts: cur.accounts.filter((a) => a.id !== id),
        log: [log(null, 'systeme', 'Compte supprimé', `@${acc.username} (dossier ${acc.caseNo}) retiré de ORVYN.`, 'Saisie analyste'), ...cur.log.filter((l) => l.accountId !== id)],
      });
    },
    [commit],
  );

  const patch = (id: string, fn: (a: TgAccount) => TgAccount, extra?: LogEntry) => {
    const cur = dbRef.current;
    commit({
      ...cur,
      accounts: cur.accounts.map((a) => (a.id === id ? fn(a) : a)),
      log: extra ? [extra, ...cur.log] : cur.log,
    });
  };

  const clearAll = useCallback(() => commit({ ...dbRef.current, counter: 0, accounts: [], log: [] }), [commit]);

  const markViewed = useCallback((id: string) => patch(id, (a) => ({ ...a, lastViewedAt: new Date().toISOString() })), [commit]);

  const addEvidence = useCallback(
    (id: string, e: Omit<Evidence, 'id' | 'collectedAt'>) => {
      const acc = dbRef.current.accounts.find((a) => a.id === id);
      patch(
        id,
        (a) => ({ ...a, evidence: [{ ...e, id: uid('ev'), collectedAt: new Date().toISOString() }, ...a.evidence] }),
        log(id, 'observation', 'Élément de preuve ajouté', `${e.title} — dossier @${acc?.username ?? ''}.`, 'Saisie analyste'),
      );
    },
    [commit],
  );

  const addTimelineEvent = useCallback(
    (id: string, e: Pick<TimelineEvent, 'title' | 'detail' | 'at'>) => {
      const acc = dbRef.current.accounts.find((a) => a.id === id);
      const now = new Date().toISOString();
      patch(
        id,
        (a) => ({ ...a, timeline: [{ id: uid('t'), observedAt: now, source: 'Saisie analyste', ...e }, ...a.timeline] }),
        log(id, 'observation', 'Événement ajouté à la chronologie', `${e.title} — dossier @${acc?.username ?? ''}.`, 'Saisie analyste'),
      );
    },
    [commit],
  );

  const applyCollectedPosts = useCallback(
    (id: string, collected: Post[], profile: { title: string | null; description: string | null }) => {
      const account = dbRef.current.accounts.find((a) => a.id === id);
      if (!account) return;
      const existingIds = new Set((account.posts ?? []).map((post) => post.id));
      const fresh = collected.filter((post, index) =>
        !existingIds.has(post.id) && collected.findIndex((candidate) => candidate.id === post.id) === index
      );
      const now = new Date().toISOString();
      const merged = new Map((account.posts ?? []).map((post) => [post.id, post]));
      for (const post of collected) {
        const previous = merged.get(post.id);
        merged.set(post.id, { ...previous, ...post });
      }
      const orderedPosts = [...merged.values()].sort((a, b) =>
        new Date(a.at).getTime() - new Date(b.at).getTime()
      );
      if (!fresh.length && !profile.title && !profile.description) return;
      patch(id, (a) => ({
        ...a,
        displayName: profile.title || a.displayName,
        bio: profile.description || a.bio,
        posts: orderedPosts,
        timeline: fresh.length ? [{ id: uid('t'), at: fresh[0].at, observedAt: now, title: 'Publications Telegram collectées', detail: fresh.length + ' nouvelle(s) publication(s) publique(s) ajoutée(s) à l’historique.', source: 'Telegram public mentions' }, ...a.timeline] : a.timeline,
      }), fresh.length ? log(id, 'publication', 'Collecte publique Telegram', fresh.length + ' nouvelle(s) publication(s) enregistrée(s).', 'Collecteur ORVYN') : undefined);
    },
    [commit],
  );

  const applyAuthoredPosts = useCallback((id: string, collected: Post[]) => {
    const account = dbRef.current.accounts.find((a) => a.id === id);
    if (!account) return;
    const merged = new Map((account.authoredPosts ?? []).map((post) => [post.id, post]));
    for (const post of collected) merged.set(post.id, { ...merged.get(post.id), ...post });
    const ordered = [...merged.values()].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    const freshCount = ordered.length - (account.authoredPosts ?? []).length;
    patch(id, (a) => ({ ...a, authoredPosts: ordered,
      timeline: freshCount > 0 ? [{ id: uid('t'), at: new Date().toISOString(), observedAt: new Date().toISOString(), title: 'Messages publics rédigés collectés', detail: freshCount + ' nouvelle(s) publication(s) publique(s) attribuée(s) au compte.', source: 'Telegram public search' }, ...a.timeline] : a.timeline,
    }), freshCount > 0 ? log(id, 'publication', 'Collecte des messages publics rédigés', freshCount + ' nouvelle(s) publication(s) enregistrée(s).', 'Collecteur ORVYN') : undefined);
  }, [commit]);

  const applyProfileSnapshot = useCallback((id: string, profile: {
    id: string; username: string; display_name: string | null; bio: string | null;
    verified: boolean; scam: boolean; fake: boolean; bot: boolean; deleted: boolean;
    photo_available: boolean; photo_id: string | null; observed_at: string; profile_url: string;
  }) => {
    const old = dbRef.current.accounts.find((account) => account.id === id);
    if (!old) return;
    const now = profile.observed_at || new Date().toISOString();
    const firstObservation = !old.profileSnapshots?.length;
    const nextFlags = { verified: profile.verified, scam: profile.scam, fake: profile.fake, bot: profile.bot, deleted: profile.deleted };
    const values: Array<[string, string | null, string | null]> = [
      ['Nom d’utilisateur', old.username, profile.username],
      ['Nom public', old.displayName, profile.display_name],
      ['Biographie', old.bio, profile.bio],
      ['Photo de profil (identifiant public)', old.photoId, profile.photo_id],
      ['Badge vérifié', old.profileFlags ? String(old.profileFlags.verified) : null, String(profile.verified)],
      ['Avertissement scam', old.profileFlags ? String(old.profileFlags.scam) : null, String(profile.scam)],
      ['Avertissement fake', old.profileFlags ? String(old.profileFlags.fake) : null, String(profile.fake)],
      ['Compte bot', old.profileFlags ? String(old.profileFlags.bot) : null, String(profile.bot)],
      ['Compte supprimé', old.profileFlags ? String(old.profileFlags.deleted) : null, String(profile.deleted)],
    ];
    const changes = firstObservation ? [] : values.filter(([_, from, to]) => from !== to && (from !== null || to !== null))
      .map(([field, from, to]) => ({ id: uid('change'), at: now, field, from, to }));
    const snapshot: ProfileSnapshot = {
      id: uid('snapshot'), observedAt: now, username: profile.username,
      displayName: profile.display_name, bio: profile.bio, photoId: profile.photo_id,
      verified: profile.verified, scam: profile.scam, fake: profile.fake, bot: profile.bot,
      deleted: profile.deleted, profileUrl: profile.profile_url,
    };
    const title = changes.length ? 'Changements du profil public détectés' : 'Profil public observé';
    const detail = changes.length
      ? changes.map((change) => change.field + ' : ' + (change.from ?? 'indisponible') + ' → ' + (change.to ?? 'indisponible')).join(' · ')
      : 'Aucun changement détecté sur les champs publics suivis.';
    patch(id, (account) => ({
      ...account,
      username: profile.username,
      telegramId: profile.id,
      displayName: profile.display_name,
      bio: profile.bio,
      photoId: profile.photo_id,
      profileFlags: nextFlags,
      links: [profile.profile_url],
      status: 'en_cours',
      profileChanges: [...changes, ...(account.profileChanges ?? [])],
      profileSnapshots: [snapshot, ...(account.profileSnapshots ?? [])],
      timeline: changes.length || firstObservation
        ? [{ id: uid('t'), at: now, observedAt: now, title, detail, source: 'Telegram public profile' }, ...account.timeline]
        : account.timeline,
    }), changes.length || firstObservation
      ? log(id, 'profil', title, detail, 'Telegram public profile')
      : undefined);
  }, [commit]);
  const value = useMemo<Store>(
    () => ({ ready, db, addAccount, removeAccount, clearAll, markViewed, addEvidence, addTimelineEvent, applyCollectedPosts, applyAuthoredPosts, applyProfileSnapshot }),
    [ready, db, addAccount, removeAccount, clearAll, markViewed, addEvidence, addTimelineEvent, applyCollectedPosts, applyAuthoredPosts, applyProfileSnapshot],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore doit être utilisé dans <StoreProvider>');
  return s;
}
