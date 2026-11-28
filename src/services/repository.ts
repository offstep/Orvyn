import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, LogEntry, TgAccount } from '../types';
import { buildDemoDatabase } from '../data/demo';
import { caseNumber } from '../lib';

export interface OrvynRepository {
  load(): Promise<Database>;
  save(db: Database): Promise<void>;
  reset(): Promise<Database>;
}

const KEY = 'orvyn.db.v1';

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
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* best effort */ }
  }

  async reset(): Promise<Database> {
    try { localStorage.removeItem(KEY); } catch { /* best effort */ }
    this.memory = null;
    return this.load();
  }
}

type AccountRow = {
  id: string;
  handle: string;
  status: 'active' | 'paused' | 'removed';
  created_at: string;
  case_no: string | null;
  record: Partial<TgAccount> | null;
};

type LogRow = { id: string; user_id: string; account_id: string | null; kind: LogEntry['kind']; title: string; detail: string | null; at: string; source: string; is_demo: boolean };

export class SupabaseRepository implements OrvynRepository {
  private saveQueue: Promise<void> = Promise.resolve();

  constructor(private readonly client: SupabaseClient, private readonly userId: string) {}

  async load(): Promise<Database> {
    const [accountsResult, logsResult] = await Promise.all([
      this.client.from('tracked_accounts').select('id, handle, status, created_at, case_no, record').eq('user_id', this.userId).order('created_at', { ascending: false }),
      this.client.from('activity_logs').select('id, account_id, kind, title, detail, at, source, is_demo').eq('user_id', this.userId).order('at', { ascending: false }),
    ]);
    if (accountsResult.error) throw accountsResult.error;
    if (logsResult.error) throw logsResult.error;

    const rows = (accountsResult.data ?? []) as AccountRow[];
    const accounts: TgAccount[] = rows.map((row, index) => {
      const saved = row.record ?? {};
      const fallbackStatus = row.status === 'paused' ? 'en_attente' : row.status === 'removed' ? 'clos' : 'ouvert';
      return {
        id: row.id,
        caseNo: row.case_no ?? saved.caseNo ?? caseNumber(index + 1),
        username: row.handle,
        telegramId: saved.telegramId ?? null,
        displayName: saved.displayName ?? null,
        bio: saved.bio ?? null,
        avatarUrl: saved.avatarUrl ?? null,
        addedAt: saved.addedAt ?? row.created_at,
        openedAt: saved.openedAt ?? row.created_at,
        lastViewedAt: saved.lastViewedAt ?? null,
        status: saved.status ?? fallbackStatus,
        isDemo: false,
        links: saved.links ?? [],
        posts: saved.posts ?? [],
        mentions: saved.mentions ?? [],
        profileChanges: saved.profileChanges ?? [],
        timeline: saved.timeline ?? [],
        evidence: saved.evidence ?? [],
        analysis: saved.analysis ?? null,
      };
    });

    const logs: LogEntry[] = (logsResult.data ?? []).map((row: any) => ({
      id: row.id,
      accountId: row.account_id,
      kind: row.kind,
      title: row.title,
      detail: row.detail,
      at: row.at,
      source: row.source,
      isDemo: row.is_demo,
    }));

    const counter = accounts.reduce((max, account) => {
      const match = account.caseNo.match(/-(\d+)$/);
      return Math.max(max, match ? Number(match[1]) : 0);
    }, 0);
    return { version: 1, counter, accounts, log: logs };
  }

  save(db: Database): Promise<void> {
    this.saveQueue = this.saveQueue.catch(() => undefined).then(() => this.persist(db));
    return this.saveQueue;
  }

  private async persist(db: Database): Promise<void> {
    const accountRows = db.accounts.filter((account) => !account.isDemo).map((account) => ({
      id: account.id,
      user_id: this.userId,
      platform: 'telegram',
      handle: account.username,
      public_url: `https://t.me/${account.username}`,
      status: account.status === 'clos' ? 'removed' : account.status === 'en_attente' ? 'paused' : 'active',
      case_no: account.caseNo,
      record: account,
      created_at: account.addedAt,
      updated_at: new Date().toISOString(),
    }));

    if (accountRows.length) {
      const { error } = await this.client.from('tracked_accounts').upsert(accountRows, { onConflict: 'id' });
      if (error) throw error;
    }

    const logRows: LogRow[] = db.log.filter((entry) => !entry.isDemo).map((entry) => ({
      id: entry.id,
      user_id: this.userId,
      account_id: entry.accountId && db.accounts.some((account) => account.id === entry.accountId) ? entry.accountId : null,
      kind: entry.kind,
      title: entry.title,
      detail: entry.detail,
      at: entry.at,
      source: entry.source,
      is_demo: false,
    }));

    if (logRows.length) {
      const { error } = await this.client.from('activity_logs').upsert(logRows, { onConflict: 'id' });
      if (error) throw error;
    }

    const [existingAccounts, existingLogs] = await Promise.all([
      this.client.from('tracked_accounts').select('id').eq('user_id', this.userId),
      this.client.from('activity_logs').select('id').eq('user_id', this.userId),
    ]);
    if (existingAccounts.error) throw existingAccounts.error;
    if (existingLogs.error) throw existingLogs.error;

    const keepAccounts = new Set(accountRows.map((row) => row.id));
    const staleAccounts = (existingAccounts.data ?? []).map((row: { id: string }) => row.id).filter((id: string) => !keepAccounts.has(id));
    if (staleAccounts.length) {
      const { error } = await this.client.from('tracked_accounts').delete().eq('user_id', this.userId).in('id', staleAccounts);
      if (error) throw error;
    }

    const keepLogs = new Set(logRows.map((row) => row.id));
    const staleLogs = (existingLogs.data ?? []).map((row: { id: string }) => row.id).filter((id: string) => !keepLogs.has(id));
    if (staleLogs.length) {
      const { error } = await this.client.from('activity_logs').delete().eq('user_id', this.userId).in('id', staleLogs);
      if (error) throw error;
    }
  }

  // Le bouton de réinitialisation recharge désormais l'espace distant sans supprimer les dossiers réels.
  async reset(): Promise<Database> {
    return this.load();
  }
}
