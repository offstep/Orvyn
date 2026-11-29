import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSession } from '../auth/session';
import { uid } from '../lib';

/**
 * Favoris & collections de groupes : créés par l'utilisateur, stockés sur CET appareil (localStorage,
 * séparés par compte). Aucune donnée n'est inventée ; la synchronisation Supabase pourra être ajoutée plus tard.
 */
export interface Collection { id: string; name: string; groupIds: string[]; createdAt: string }
interface Library { favorites: string[]; collections: Collection[] }
interface Api extends Library {
  isFavorite: (gid: string) => boolean;
  toggleFavorite: (gid: string) => void;
  createCollection: (name: string) => Collection;
  renameCollection: (id: string, name: string) => void;
  deleteCollection: (id: string) => void;
  toggleInCollection: (cid: string, gid: string) => void;
  clearAll: () => void;
}

const Ctx = createContext<Api | null>(null);
const key = (uidv: string) => `orvyn.library.v1.${uidv}`;

export function LibraryProvider({ children }: { children: ReactNode }) {
  const userId = useSession().user.id;
  const [lib, setLib] = useState<Library>(() => {
    try { const raw = localStorage.getItem(key(userId)); if (raw) return JSON.parse(raw) as Library; } catch { /* ignoré */ }
    return { favorites: [], collections: [] };
  });
  useEffect(() => { try { localStorage.setItem(key(userId), JSON.stringify(lib)); } catch { /* ignoré */ } }, [lib, userId]);

  const toggleFavorite = useCallback((gid: string) => setLib((l) => ({ ...l, favorites: l.favorites.includes(gid) ? l.favorites.filter((x) => x !== gid) : [gid, ...l.favorites] })), []);
  const createCollection = useCallback((name: string) => {
    const c: Collection = { id: uid('col'), name: name.trim(), groupIds: [], createdAt: new Date().toISOString() };
    setLib((l) => ({ ...l, collections: [c, ...l.collections] }));
    return c;
  }, []);
  const renameCollection = useCallback((id: string, name: string) => setLib((l) => ({ ...l, collections: l.collections.map((c) => (c.id === id ? { ...c, name: name.trim() } : c)) })), []);
  const deleteCollection = useCallback((id: string) => setLib((l) => ({ ...l, collections: l.collections.filter((c) => c.id !== id) })), []);
  const toggleInCollection = useCallback((cid: string, gid: string) => setLib((l) => ({ ...l, collections: l.collections.map((c) => (c.id === cid ? { ...c, groupIds: c.groupIds.includes(gid) ? c.groupIds.filter((x) => x !== gid) : [...c.groupIds, gid] } : c)) })), []);
  const clearAll = useCallback(() => setLib({ favorites: [], collections: [] }), []);

  const value = useMemo<Api>(() => ({ ...lib, isFavorite: (g) => lib.favorites.includes(g), toggleFavorite, createCollection, renameCollection, deleteCollection, toggleInCollection, clearAll }), [lib, toggleFavorite, createCollection, renameCollection, deleteCollection, toggleInCollection, clearAll]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLibrary(): Api {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLibrary doit être utilisé dans <LibraryProvider>');
  return c;
}
