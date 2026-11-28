import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Database, Evidence, LogEntry, Post, TgAccount, TimelineEvent } from '../types';
import type { OrvynRepository } from '../services/repository';
import { caseNumber, uid } from '../lib';

interface Store {
  ready: boolean;
  db: Database;
  addAccount: (username: string) => TgAccount;
  removeAccount: (id: string) => void;
  markViewed: (id: string) => void;
  addEvidence: (id: string, e: Omit<Evidence, 'id' | 'collectedAt'>) => void;
  addTimelineEvent: (id: string, e: Pick<TimelineEvent, 'title' | 'detail' | 'at'>) => void;
  applyCollectedPosts: (id: string, posts: Post[], profile: { title: string | null; description: string | null }, collectedAt: string) => void;
  resetDemo: () => Promise<void>;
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
    let active = true;
    Promise.all([repository.load(), new Promise((r) => setTimeout(r, 650))])
      .then(([loaded]) => {
        if (!active) return;
        setDb(loaded);
        setReady(true);
      })
      .catch((error) => {
        console.error('ORVYN: impossible de charger les données distantes', error);
        if (active) setReady(true);
      });
    return () => { active = false; };
  }, [repository]);

  const commit = useCallback(
    (next: Database) => {
      setDb(next);
      void repository.save(next).catch((error) => {
        console.error('ORVYN: échec de synchronisation avec Supabase', error);
      });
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
    isDemo: false,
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
        isDemo: false,
        links: [],
        posts: [],
        mentions: [],
        profileChanges: [],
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
    (id: string, posts: Post[], profile: { title: string | null; description: string | null }, collectedAt: string) => {
      const existing = dbRef.current.accounts.find((a) => a.id === id);
      if (!existing) return;
      const known = new Set(existing.posts.map((post) => post.id));
      const fresh = posts.filter((post) => !known.has(post.id));
      patch(
        id,
        (a) => ({
          ...a,
          displayName: profile.title ?? a.displayName,
          bio: profile.description ?? a.bio,
          posts: [...fresh, ...a.posts],
          timeline: [
            ...fresh.map((post) => ({
              id: uid('t'), at: post.at, observedAt: collectedAt,
              title: 'Publication publique observée', detail: post.excerpt || null, source: 'Telegram public preview',
            })),
            ...a.timeline,
          ],
        }),
        log(id, 'observation', 'Collecte Telegram terminée', posts.length + ' publication(s) visible(s), ' + fresh.length + ' nouvelle(s) dans le dossier @' + existing.username + '.', 'Collecteur ORVYN'),
      );
    },
    [commit],
  );
  const resetDemo = useCallback(async () => {
    setReady(false);
    const fresh = await repository.reset();
    setDb(fresh);
    setReady(true);
  }, [repository]);

  const value = useMemo<Store>(
    () => ({ ready, db, addAccount, removeAccount, markViewed, addEvidence, addTimelineEvent, applyCollectedPosts, resetDemo }),
    [ready, db, addAccount, removeAccount, markViewed, addEvidence, addTimelineEvent, applyCollectedPosts, resetDemo],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore doit être utilisé dans <StoreProvider>');
  return s;
}
