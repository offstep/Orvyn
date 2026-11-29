import { useMemo, useState } from 'react';
import { LuSearch, LuExternalLink, LuMessageSquareText, LuCalendarDays } from 'react-icons/lu';
import { Section } from './shared';
import { formatDate } from '../lib';
import { api } from '../services/telegram-api';
import { useStore } from '../store/store';
import type { TgAccount } from '../types';

export function MessagesTab({ account }: { account: TgAccount }) {
  const [query, setQuery] = useState('');
  const { applyCollectedPosts } = useStore();
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectInfo, setCollectInfo] = useState<string | null>(null);
  const [nextOffsetRate, setNextOffsetRate] = useState<number | null>(null);
  const collect = async (cursor: number | null = null) => {
    setCollecting(true); setCollectError(null); setCollectInfo(null);
    try {
      const suffix = cursor === null ? '' : `?offset_rate=${encodeURIComponent(String(cursor))}`;
      const result = await api<{
        posts: Array<{ id: string; at: string; excerpt: string; url: string | null; source_username?: string | null; source_title?: string | null }>;
        count: number;
        pages_scanned: number;
        has_more: boolean;
        next_offset_rate: number | null;
      }>(`/telegram/public-mentions/${encodeURIComponent(account.username)}${suffix}`);
      const posts = result.posts.map((post) => ({
        id: post.id,
        at: post.at,
        excerpt: post.excerpt,
        url: post.url,
        sourceUsername: post.source_username ?? null,
        sourceTitle: post.source_title ?? null,
      }));
      applyCollectedPosts(account.id, posts, { title: account.displayName, description: account.bio });
      setNextOffsetRate(result.next_offset_rate ?? null);
      setCollectInfo(
        `${result.count} publication(s) trouvée(s) sur ${result.pages_scanned} page(s). ` +
        (result.has_more
          ? 'Des publications plus anciennes sont encore disponibles : charge le lot suivant.'
          : 'Fin des résultats publics accessibles pour cette recherche.')
      );
    } catch (error) { setCollectError(error instanceof Error ? error.message : 'La collecte publique a échoué.'); }
    finally { setCollecting(false); }
  };
  const messages = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return [...(account.posts ?? [])]
      .filter((post) => !q || post.excerpt.toLocaleLowerCase().includes(q))
      .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [account.posts, query]);

  return (
    <Section title="Messages publics" aside={<span className="messages-count">{account.posts.length} collecté(s)</span>}>
      <div className="messages-intro">
        <div className="messages-avatar">{(account.displayName || account.username).slice(0, 1).toUpperCase()}</div>
        <div><strong>@{account.username}</strong><small>Messages trouvés dans des espaces publics Telegram</small></div>
      </div>
      <div className="messages-actions"><button className="btn secondary" onClick={() => void collect(null)} disabled={collecting}>{collecting ? "Recherche des publications…" : "Rechercher les mentions publiques"}</button>{nextOffsetRate !== null && <button className="btn secondary" onClick={() => void collect(nextOffsetRate)} disabled={collecting}>{collecting ? "Chargement…" : "Charger les publications plus anciennes"}</button>}</div>
      {collectInfo && <p className="muted-text" role="status">{collectInfo}</p>}
      {collectError && <p className="form-error" role="alert">{collectError}</p>}
      <label className="messages-search">
        <LuSearch size={17} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher dans les messages…" />
      </label>

      {messages.length === 0 ? (
        <div className="messages-empty">
          <span><LuMessageSquareText size={24} /></span>
          <strong>{account.posts.length === 0 ? 'Aucun message collecté' : 'Aucun résultat'}</strong>
          <p>{account.posts.length === 0
            ? 'Lance une recherche pour trouver des publications publiques qui mentionnent explicitement ce username. ORVYN n’invente aucun message.'
            : 'Essaie avec un autre mot-clé.'}</p>
        </div>
      ) : (
        <div className="messages-feed">
          {messages.map((post) => (
            <article className="public-message" key={post.id}>
              <div className="public-message-head">
                <span className="messages-avatar small">{(account.displayName || account.username).slice(0, 1).toUpperCase()}</span>
                <div><strong>{post.sourceTitle || (post.sourceUsername ? `@${post.sourceUsername}` : "Canal public")}</strong><small>{post.sourceUsername ? `@${post.sourceUsername} · ` : ""}<LuCalendarDays size={12} /> {formatDate(post.at, true)}</small></div>
                <span className="public-tag">MENTION PUBLIQUE</span>
              </div>
              <p className="public-message-text">{post.excerpt}</p>
              <div className="public-message-foot">
                <span>Mention publique de @{account.username}</span>
                {post.url && <a href={post.url} target="_blank" rel="noreferrer">Voir la source <LuExternalLink size={13} /></a>}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="messages-disclaimer">Résultats limités aux publications de canaux publics qui mentionnent explicitement ce compte. Cela ne représente pas les messages écrits par le titulaire du profil. Aucun contenu privé n’est consulté.</p>
    </Section>
  );
}
