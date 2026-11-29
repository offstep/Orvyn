import { useMemo, useState } from 'react';
import { LuSearch, LuExternalLink, LuMessageSquareText, LuCalendarDays } from 'react-icons/lu';
import { Section } from './shared';
import { formatDate } from '../lib';
import type { TgAccount } from '../types';

export function MessagesTab({ account }: { account: TgAccount }) {
  const [query, setQuery] = useState('');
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
        <div><strong>@{account.username}</strong><small>Publications et messages publics enregistrés dans ORVYN</small></div>
      </div>
      <label className="messages-search">
        <LuSearch size={17} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher dans les messages…" />
      </label>

      {messages.length === 0 ? (
        <div className="messages-empty">
          <span><LuMessageSquareText size={24} /></span>
          <strong>{account.posts.length === 0 ? 'Aucun message collecté' : 'Aucun résultat'}</strong>
          <p>{account.posts.length === 0
            ? 'Les contenus publics collectés pour ce compte apparaîtront ici. ORVYN n’invente aucun message.'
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
      <p className="messages-disclaimer">Affichage des éléments déjà collectés et enregistrés. Aucun contenu privé ou message non observé n’est ajouté.</p>
    </Section>
  );
}
