import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, LogEntry, TgAccount } from '../types';

export interface OrvynRepository {
  load(): Promise<Database>;
  save(db: Database): Promise<void>;
}

const emptyDatabase = (): Database => ({ version: 1, counter: 0, accounts: [], log: [] });

/** Stockage Supabase isolé par utilisateur ; RLS reste la barrière d'autorisation. */
export class SupabaseRepository implements OrvynRepository {
  constructor(private readonly client: SupabaseClient, private readonly userId: string) {}

  async load(): Promise<Database> {
    // On charge d'abord les dossiers explicitement ajoutés dans ORVYN.
    // Les observations des anciennes sources découvertes automatiquement sont ainsi exclues.
    const accountsResult = await this.client
      .from('tracked_accounts')
      .select('id, handle, case_no, record, created_at, status')
      .eq('user_id', this.userId)
      .filter('record->>telegram_id', 'is', 'null');
    if (accountsResult.error) throw new Error(`Chargement des dossiers impossible : ${accountsResult.error.message}`);

    const accountRows = accountsResult.data ?? [];
    const accountIds = accountRows.map((row: any) => row.id);
    const [logsResult, observationsResult] = await Promise.all([
      this.client.from('activity_logs').select('id, account_id, kind, title, detail, at, source')
        .eq('user_id', this.userId).order('at', { ascending: false }),
      accountIds.length
        ? this.client.from('observations').select('id, account_id, source_record_id, source_url, content_text, published_at, observed_at, event_type, metadata')
            .eq('user_id', this.userId).eq('event_type', 'public_post').in('account_id', accountIds).order('observed_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (logsResult.error) throw new Error(`Chargement du journal impossible : ${logsResult.error.message}`);
    if (observationsResult.error) throw new Error(`Chargement des observations impossible : ${observationsResult.error.message}`);

    const postsByAccount = new Map<string, Array<{ id: string; at: string; excerpt: string; url: string | null; views?: number | null; forwards?: number | null; hasMedia?: boolean }>>();
    const derivedLogs: LogEntry[] = [];
    for (const row of observationsResult.data ?? []) {
      const posts = postsByAccount.get(row.account_id) ?? [];
      const metadata = (row.metadata ?? {}) as { views?: number | null; forwards?: number | null; has_media?: boolean };
      const postId = row.source_record_id ?? row.id;
      const excerpt = row.content_text ?? 'Publication publique sans texte.';
      const views = Number(metadata.views ?? 0) || 0;
      const forwards = Number(metadata.forwards ?? 0) || 0;
      const at = row.published_at ?? row.observed_at;
      posts.push({ id: postId, at, excerpt, url: row.source_url, views, forwards, hasMedia: Boolean(metadata.has_media) });
      const shortText = excerpt.length > 150 ? excerpt.slice(0, 147) + '…' : excerpt;
      const engagement = [views ? `${views.toLocaleString('fr-FR')} vues` : '', forwards ? `${forwards} transfert(s)` : '', metadata.has_media ? 'média' : ''].filter(Boolean).join(' · ');
      derivedLogs.push({
        id: `derived:tg-post:${row.account_id}:${postId}`,
        accountId: row.account_id,
        kind: 'publication',
        title: 'Publication Telegram observée',
        detail: [shortText, engagement].filter(Boolean).join(' — ') || 'Nouvelle publication publique.',
        at,
        source: 'Collecte Telegram ORVYN',
      });
      // Signal d'engagement transparent : au moins 1 000 vues ou 3 transferts.
      if (views >= 1000 || forwards >= 3) {
        derivedLogs.push({
          id: `derived:tg-signal:${row.account_id}:${postId}`,
          accountId: row.account_id,
          kind: 'important',
          title: 'Signal d’engagement détecté',
          detail: `Publication @${accountRows.find((a: any) => a.id === row.account_id)?.handle?.replace(/^@/, '') ?? 'source'} : ${[views >= 1000 ? `${views.toLocaleString('fr-FR')} vues` : '', forwards >= 3 ? `${forwards} transferts` : ''].filter(Boolean).join(' · ')}.`,
          at,
          source: 'Règle ORVYN · engagement public',
        });
      }
      postsByAccount.set(row.account_id, posts);
    }
    const accounts = accountRows.map((row: any) => {
      const record = (row.record ?? {}) as Partial<TgAccount> & { title?: string; description?: string };
      const storedPosts = record.posts ?? [];
      const observationPosts = postsByAccount.get(row.id) ?? [];
      const mergedPosts = [...observationPosts, ...storedPosts.filter((post) => !observationPosts.some((observed) => observed.id === post.id))];
      const username = String(row.handle ?? record.username ?? '').replace(/^@/, '');
      const now = row.created_at ?? new Date().toISOString();
      const status = ['ouvert', 'en_cours', 'en_attente', 'clos'].includes(String(record.status)) ? record.status as TgAccount['status'] : 'ouvert';
      return {
        ...record,
        id: row.id,
        caseNo: row.case_no ?? record.caseNo ?? `TG-${username || row.id.slice(0, 8)}`,
        username,
        displayName: record.displayName ?? record.title ?? username,
        bio: record.bio ?? record.description ?? null,
        addedAt: record.addedAt ?? now,
        openedAt: record.openedAt ?? now,
        lastViewedAt: record.lastViewedAt ?? null,
        status,
        links: record.links ?? [],
        posts: mergedPosts,
        mentions: record.mentions ?? [],
        profileChanges: record.profileChanges ?? [],
        timeline: record.timeline ?? [],
        evidence: record.evidence ?? [],
        analysis: record.analysis ?? null,
      } as TgAccount;
    });
    const storedLogs: LogEntry[] = (logsResult.data ?? []).map((row: any) => ({
      id: row.id,
      accountId: row.account_id,
      kind: row.kind,
      title: row.title,
      detail: row.detail,
      at: row.at,
      source: row.source,
    }));
    const logs = [...storedLogs, ...derivedLogs].sort((a, b) => +new Date(b.at) - +new Date(a.at));
    const maxCounter = accounts.reduce((max, account) => {
      const match = account.caseNo?.match(/-(\d+)$/);
      return Math.max(max, match ? Number(match[1]) : 0);
    }, 0);
    return { version: 1, counter: maxCounter, accounts, log: logs };
  }

  async save(db: Database): Promise<void> {
    // Les identifiants de dossier sont des UUID, comme l'exige tracked_accounts.id.
    const accounts = db.accounts;
    const accountIds = new Set(accounts.map((account) => account.id));
    const accountRows = accounts.map((account) => ({
      id: account.id,
      user_id: this.userId,
      platform: 'telegram',
      handle: account.username,
      public_url: `https://t.me/${account.username}`,
      status: 'active',
      case_no: account.caseNo,
      record: account,
      updated_at: new Date().toISOString(),
    }));

    if (accountRows.length) {
      const { error } = await this.client.from('tracked_accounts').upsert(accountRows, { onConflict: 'id' });
      if (error) throw new Error(`Enregistrement des dossiers impossible : ${error.message}`);
    }

    const { data: storedAccounts, error: readAccountsError } = await this.client
      .from('tracked_accounts').select('id').eq('user_id', this.userId);
    if (readAccountsError) throw new Error(`Vérification des dossiers impossible : ${readAccountsError.message}`);
    for (const row of storedAccounts ?? []) {
      if (!accountIds.has(row.id)) {
        const { error } = await this.client.from('tracked_accounts').delete().eq('id', row.id).eq('user_id', this.userId);
        if (error) throw new Error(`Suppression du dossier impossible : ${error.message}`);
      }
    }

    // Les entrées dérivées des observations sont recalculées à chaque chargement et ne sont pas écrites en UUID dans activity_logs.\n    const logs = db.log.filter((entry) => !entry.id.startsWith('derived:') && (!entry.accountId || accountIds.has(entry.accountId)));
    const logRows = logs.map((entry) => ({
      id: entry.id,
      user_id: this.userId,
      account_id: entry.accountId,
      kind: entry.kind,
      title: entry.title,
      detail: entry.detail,
      at: entry.at,
      source: entry.source,
      is_demo: false,
    }));
    if (logRows.length) {
      const { error } = await this.client.from('activity_logs').upsert(logRows, { onConflict: 'id' });
      if (error) throw new Error(`Enregistrement du journal impossible : ${error.message}`);
    }

    const logIds = new Set(logs.map((entry) => entry.id));
    const { data: storedLogs, error: readLogsError } = await this.client
      .from('activity_logs').select('id').eq('user_id', this.userId);
    if (readLogsError) throw new Error(`Vérification du journal impossible : ${readLogsError.message}`);
    for (const row of storedLogs ?? []) {
      if (!logIds.has(row.id)) {
        const { error } = await this.client.from('activity_logs').delete().eq('id', row.id).eq('user_id', this.userId);
        if (error) throw new Error(`Nettoyage du journal impossible : ${error.message}`);
      }
    }
  }

}
