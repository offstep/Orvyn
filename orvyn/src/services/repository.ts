import type { Database } from '../types';
import { buildDemoDatabase } from '../data/demo';

/**
 * Couche d'accès aux données. L'UI ne parle qu'à cette interface :
 * brancher Supabase = écrire un SupabaseRepository (tables `accounts`, `log`, `evidence`…)
 * et le passer à <StoreProvider repository={…} /> — aucune modification des écrans.
 */
export interface OrvynRepository {
  load(): Promise<Database>;
  save(db: Database): Promise<void>;
  reset(): Promise<Database>;
}

const KEY = 'orvyn.db.v1';

/** Implémentation du prototype : mémoire + localStorage (best effort). */
export class LocalRepository implements OrvynRepository {
  private memory: Database | null = null;

  async load(): Promise<Database> {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const db = JSON.parse(raw) as Database;
        if (db?.version === 1) return (this.memory = db);
      }
    } catch {
      /* stockage indisponible : on retombe sur la mémoire */
    }
    return (this.memory = this.memory ?? buildDemoDatabase());
  }

  async save(db: Database): Promise<void> {
    this.memory = db;
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
    } catch {
      /* ignoré */
    }
  }

  async reset(): Promise<Database> {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignoré */
    }
    this.memory = null;
    return this.load();
  }
}

// Exemple d'implémentation future :
// export class SupabaseRepository implements OrvynRepository { constructor(private client: SupabaseClient) {} … }
