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
  const collect = async () => {
    setCollecting(true); setCollectError(null); setCollectInfo(null);
    try {
      const result = await api<{ posts: Array<{ id: string; at: string; excerpt: string; url: string | null }>; count: number }>(`/telegram/public-mentions/${encodeURIComponent(account.username)}`);
      applyCollectedPosts(account.id, result.posts, { title: account.displayName, description: account.bio });
      setCollectInfo(result.count ? `${result.count} publication(s) publique(s) mentionnant @${account.username} trouvée(s) et enregistrée(s).` : `Aucune publication publique mentionnant @${account.username} n’a été trouvée dans les résultats Telegram.`);
    } catch (error) { setCollectError(error instanceof Error ? error.message : 'La collecte publique a échoué.'); }
    finally { setCollecting(false); }
  };
  const messages = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return [...(account.posts ?? [])]
      .filter((post) => !q || post.excerpt.toLocaleLowerCase().includes(q))
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [account.posts, query]);

  return (
    <Section title="Messages publics" aside={<span className="messages-count">{account.posts.length} collecté(s)</span>}>
      <div className="messages-intro">
        <div className="messages-avatar">{(account.displayName || account.username).slice(0, 1).toUpperCase()}</div>
        <div><strong>@{account.username}</strong><small>Messages trouvés dans des espaces publics Telegram</small></div>
      </div>
      <div className="messages-actions"><button className="btn secondary" onClick={() => void collect()} disabled={collecting}>{collecting ? "Recherche des publications…" : "Rechercher les mentions publiques"}</button></div>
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
                <div><strong>@{account.username}</strong><small><LuCalendarDays size={12} /> {formatDate(post.at, true)}</small></div>
                <span className="public-tag">PUBLIC</span>
              </div>
              <p className="public-message-text">{post.excerpt}</p>
              <div className="public-message-foot">
                <span>Enregistré dans ORVYN</span>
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
