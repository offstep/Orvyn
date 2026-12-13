import { useMemo, useState } from 'react';
import { LuSearch, LuExternalLink, LuMessageSquareText, LuCalendarDays, LuPenLine, LuAtSign, LuArrowDownWideNarrow, LuFilter, LuRotateCcw, LuChevronDown, LuUsers } from 'react-icons/lu';
import { Section } from './shared';
import { formatDate } from '../lib';
import { api } from '../services/telegram-api';
import { useStore } from '../store/store';
import type { TgAccount, Post } from '../types';

type FeedMode = 'authored' | 'mentions';
type AuthorFilter = 'all' | 'target' | 'other' | 'unknown';
type SortOrder = 'newest' | 'oldest';

export function MessagesTab({ account }: { account: TgAccount }) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<FeedMode>('authored');
  const [authorFilter, setAuthorFilter] = useState<AuthorFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const { applyCollectedPosts, applyAuthoredPosts, applyProfileSnapshot } = useStore();
  const [collecting, setCollecting] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collectInfo, setCollectInfo] = useState<string | null>(null);
  const [nextOffsetRate, setNextOffsetRate] = useState<number | null>(null);
  const [indexResults, setIndexResults] = useState<any | null>(null);
  const [indexing, setIndexing] = useState(false);

  const searchExternalIndexes = async () => {
    setIndexing(true); setCollectError(null); setIndexResults(null);
    try {
      const result = await api<any>('/telegram/public-index/' + encodeURIComponent(account.username));
      setIndexResults(result);
    } catch (error) {
      setCollectError(error instanceof Error ? error.message : 'La recherche dans les index externes a échoué.');
    } finally { setIndexing(false); }
  };

  const collectDeepResearch = async () => {
    setCollecting(true); setCollectError(null); setCollectInfo(null); setNextOffsetRate(null);
    try {
      const result = await api<any>('/telegram/public-research/' + encodeURIComponent(account.username));
      const toPosts = (items: any[]): Post[] => items.map((post) => ({ id: post.id, at: post.at, excerpt: post.excerpt, url: post.url, sourceUsername: post.source_username, sourceTitle: post.source_title, authorAttribution: post.author_attribution, authorUsername: post.author_username }));
      applyProfileSnapshot(account.id, result.target);
      applyAuthoredPosts(account.id, toPosts(result.authored_publications));
      applyCollectedPosts(account.id, toPosts(result.public_mentions), { title: result.target.display_name, description: result.target.bio });
      setNextOffsetRate(result.collection.next_mentions_cursor ?? null);
      setCollectInfo('Collecte approfondie : ' + result.collection.counts.authored + ' publication(s) attribuée(s), ' + result.collection.counts.mentions + ' mention(s) publique(s), ' + result.collection.counts.overlap + ' chevauchement(s). ' + result.collection.coverage.note);
    } catch (error) { setCollectError(error instanceof Error ? error.message : 'La collecte approfondie a échoué.'); }
    finally { setCollecting(false); }
  };

  const collectMentions = async (cursor: number | null = null) => {
    setCollecting(true); setCollectError(null); setCollectInfo(null);
    try {
      const suffix = cursor === null ? '' : `?offset_rate=${encodeURIComponent(String(cursor))}`;
      const result = await api<{posts:Post[];count:number;pages_scanned:number;has_more:boolean;next_offset_rate:number|null}>(`/telegram/public-mentions/${encodeURIComponent(account.username)}${suffix}`);
      applyCollectedPosts(account.id, (result.posts as any[]).map((post) => ({ ...post, sourceUsername: post.source_username, sourceTitle: post.source_title, authorAttribution: post.author_attribution, authorUsername: post.author_username })), { title: account.displayName, description: account.bio });
      setNextOffsetRate(result.next_offset_rate ?? null);
      setCollectInfo(`${result.count} mention(s) publique(s) trouvée(s) sur ${result.pages_scanned} page(s).`);
    } catch (error) { setCollectError(error instanceof Error ? error.message : 'La collecte a échoué.'); }
    finally { setCollecting(false); }
  };

  const collectAuthored = async () => {
    setCollecting(true); setCollectError(null); setCollectInfo(null);
    try {
      const result = await api<{posts:Post[];count:number;pages_scanned:number}>(`/telegram/public-authored/${encodeURIComponent(account.username)}`);
      applyAuthoredPosts(account.id, (result.posts as any[]).map((post) => ({ ...post, sourceUsername: post.source_username, sourceTitle: post.source_title })));
      setCollectInfo(`${result.count} message(s) public(s) attribué(s) au compte trouvés sur ${result.pages_scanned} page(s).`);
    } catch (error) { setCollectError(error instanceof Error ? error.message : 'La recherche a échoué.'); }
    finally { setCollecting(false); }
  };

  const activePosts = mode === 'authored' ? (account.authoredPosts ?? []) : (account.posts ?? []);
  const messages = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const start = fromDate ? new Date(fromDate + 'T00:00:00').getTime() : Number.NEGATIVE_INFINITY;
    const end = toDate ? new Date(toDate + 'T23:59:59.999').getTime() : Number.POSITIVE_INFINITY;
    return [...activePosts]
      .filter((post) => {
        const at = new Date(post.at).getTime();
        const author = (post.authorUsername || '').toLocaleLowerCase();
        const channel = (post.sourceTitle || post.sourceUsername || '').toLocaleLowerCase();
        const haystack = [post.excerpt, author, channel, post.at].join(' ').toLocaleLowerCase();
        const authorMatches = mode === 'authored' || authorFilter === 'all' ||
          (authorFilter === 'target' && post.authorAttribution === 'target') ||
          (authorFilter === 'other' && post.authorAttribution === 'other') ||
          (authorFilter === 'unknown' && (!post.authorAttribution || post.authorAttribution === 'unknown'));
        return (!q || haystack.includes(q)) && authorMatches && at >= start && at <= end;
      })
      .sort((a, b) => sortOrder === 'newest'
        ? new Date(b.at).getTime() - new Date(a.at).getTime()
        : new Date(a.at).getTime() - new Date(b.at).getTime());
  }, [activePosts, query, mode, authorFilter, fromDate, toDate, sortOrder]);

  const groupedMessages = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; username: string | null; kind: 'target' | 'other' | 'unknown'; posts: Post[] }>();
    for (const post of messages) {
      const isTarget = mode === 'authored' || post.authorAttribution === 'target';
      const isUnknown = mode === 'mentions' && (!post.authorAttribution || post.authorAttribution === 'unknown');
      const username = isTarget ? account.username : (post.authorUsername || null);
      const kind = isUnknown ? 'unknown' : isTarget ? 'target' : 'other';
      const key = isUnknown ? '__unknown__' : username ? username.toLocaleLowerCase() : '__other__';
      const label = isUnknown ? 'Auteur non identifié' : username ? '@' + username : 'Autre auteur';
      const group = groups.get(key) ?? { key, label, username, kind, posts: [] };
      group.posts.push(post);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [messages, mode, account.username]);
  const [collapsedUsers, setCollapsedUsers] = useState<string[]>([]);
  const toggleUser = (key: string) => setCollapsedUsers((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
  const resetFilters = () => { setQuery(''); setAuthorFilter('all'); setFromDate(''); setToDate(''); setSortOrder('newest'); };
  const hasFilters = !!query || authorFilter !== 'all' || !!fromDate || !!toDate || sortOrder !== 'newest';

  return <Section title="Publications Telegram" aside={<span className="messages-count">{messages.length} / {activePosts.length} affichée(s)</span>}>
    <div className="messages-workspace">
    <div className="message-switch" role="tablist" aria-label="Type de publication">
      <button role="tab" aria-selected={mode==='authored'} className={mode==='authored'?'active':''} onClick={()=>{setMode('authored');setQuery('');setAuthorFilter('all');setCollectError(null);setCollectInfo(null);}}><LuPenLine size={15}/> Messages du compte <span>{account.authoredPosts?.length ?? 0}</span></button>
      <button role="tab" aria-selected={mode==='mentions'} className={mode==='mentions'?'active':''} onClick={()=>{setMode('mentions');setQuery('');setAuthorFilter('all');setCollectError(null);setCollectInfo(null);}}><LuAtSign size={15}/> Mentions publiques <span>{account.posts?.length ?? 0}</span></button>
    </div>

    <div className="messages-intro"><div className="messages-avatar">{(account.displayName || account.username).slice(0,1).toUpperCase()}</div><div><strong>@{account.username}</strong><small>{mode==='authored'?'Messages publics attribués à ce compte par la source.':'Publications publiques mentionnant ce username ; l’auteur est vérifié séparément.'}</small></div></div>

    <div className="messages-overview" aria-label="Résumé des publications">
      <div className="messages-overview-item"><span className="messages-overview-icon"><LuMessageSquareText size={17}/></span><span><strong>{account.authoredPosts?.length ?? 0}</strong><small>Publications attribuées</small></span></div>
      <div className="messages-overview-item"><span className="messages-overview-icon"><LuAtSign size={17}/></span><span><strong>{account.posts?.length ?? 0}</strong><small>Mentions publiques</small></span></div>
      <div className="messages-overview-item"><span className="messages-overview-icon"><LuUsers size={17}/></span><span><strong>{groupedMessages.length}</strong><small>Auteurs affichés</small></span></div>
    </div>
    <div className="messages-actions">
      <button className="btn primary" onClick={() => void collectDeepResearch()} disabled={collecting}>{collecting ? "Collecte en cours…" : "Lancer la collecte approfondie"}</button>
      <button className="btn secondary" onClick={() => void searchExternalIndexes()} disabled={indexing}>{indexing ? "Exploration des index…" : "Explorer les index externes"}</button>
      <button className="btn secondary" onClick={()=>void (mode==='authored'?collectAuthored():collectMentions(null))} disabled={collecting}>{collecting?'Recherche en cours…':mode==='authored'?'Rechercher ses messages publics':'Rechercher les mentions publiques'}</button>
      {mode==='mentions' && nextOffsetRate!==null && <button className="btn secondary" onClick={()=>void collectMentions(nextOffsetRate)} disabled={collecting}>Charger le lot suivant</button>}
    </div>
    {collectInfo && <p className="muted-text" role="status">{collectInfo}</p>}
    {indexResults && <div className="external-index-results">
      <div className="messages-disclaimer">Index externes : correspondances textuelles du username uniquement. Elles ne prouvent pas une identité commune avec le compte Telegram.</div>
      <p className="muted-text" role="status">{indexResults.count} résultat(s) distinct(s) · {indexResults.providers.map((provider: any) => provider.name + ': ' + provider.count + ' (' + provider.status + ')').join(' · ')}</p>
      {indexResults.results.map((item: any) => <article className="public-message" key={item.url}>
        <div className="public-message-head"><div><strong>{item.title}</strong><small>{item.provider} · {item.domain}{item.published_at ? ' · ' + item.published_at : ''}</small></div><span className="public-tag">NON VÉRIFIÉ</span></div>
        {item.snippet && <p className="public-message-text">{item.snippet}</p>}
        <div className="public-message-foot"><span>Correspondance textuelle</span><a href={item.url} target="_blank" rel="noreferrer">Consulter la source <LuExternalLink size={13}/></a></div>
      </article>)}
      {indexResults.results.length === 0 && <p className="muted-text">Aucun résultat externe retourné par les fournisseurs disponibles.</p>}
    </div>}
    {collectError && <p className="form-error" role="alert">{collectError}</p>}
    {mode==='authored' && <p className="messages-disclaimer">Recherche limitée aux messages publics indexés où la source attribue ce compte comme auteur. Elle ne garantit pas un historique exhaustif de tous les groupes.</p>}

    <div className="messages-filter-panel">
      <label className="messages-search"><LuSearch size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Texte, auteur, canal ou date…" aria-label="Rechercher dans les messages"/></label>
      <div className="messages-filter-row">
        {mode === 'mentions' && <label className="messages-filter-control"><LuFilter size={14}/><select value={authorFilter} onChange={e=>setAuthorFilter(e.target.value as AuthorFilter)} aria-label="Filtrer par auteur"><option value="all">Tous les auteurs</option><option value="target">Écrit par la cible</option><option value="other">Autre auteur</option><option value="unknown">Auteur inconnu</option></select></label>}
        <label className="messages-filter-control"><LuArrowDownWideNarrow size={14}/><select value={sortOrder} onChange={e=>setSortOrder(e.target.value as SortOrder)} aria-label="Ordre chronologique"><option value="newest">Plus récents d'abord</option><option value="oldest">Plus anciens d'abord</option></select></label>
        <label className="messages-date"><span>Du</span><input type="date" value={fromDate} max={toDate || undefined} onChange={e=>setFromDate(e.target.value)} aria-label="Date de début"/></label>
        <label className="messages-date"><span>Au</span><input type="date" value={toDate} min={fromDate || undefined} onChange={e=>setToDate(e.target.value)} aria-label="Date de fin"/></label>
        {hasFilters && <button className="btn ghost small messages-reset" onClick={resetFilters}><LuRotateCcw size={14}/> Réinitialiser</button>}
      </div>
    </div>

    {messages.length===0 ? <div className="messages-empty"><span><LuMessageSquareText size={24}/></span><strong>{activePosts.length===0?'Aucune publication enregistrée':'Aucun résultat'}</strong><p>{activePosts.length===0?(mode==='authored'?'Lance une recherche pour trouver les messages publics attribués à ce compte.':'Lance une recherche pour trouver les publications publiques qui mentionnent ce compte.'):'Modifie les filtres ou élargis la période.'}</p></div> :
      <div className="messages-user-grid">{groupedMessages.map((group) => {
        const collapsed = collapsedUsers.includes(group.key);
        return <section className={`messages-user-card kind-${group.kind} ${collapsed ? 'is-collapsed' : ''}`} key={group.key}>
          <button className="messages-user-card-head" onClick={() => toggleUser(group.key)} aria-expanded={!collapsed}>
            <span className="messages-user-avatar">{group.username ? group.username.slice(0, 1).toUpperCase() : <LuUsers size={18}/>}</span>
            <span className="messages-user-meta"><strong>{group.label}</strong><small>{group.kind === 'target' ? 'Compte cible' : group.kind === 'other' ? 'Autre utilisateur public' : 'Identité non établie'}</small></span>
            <span className="messages-user-count">{group.posts.length} message{group.posts.length > 1 ? 's' : ''}</span>
            <LuChevronDown className="messages-user-chevron" size={18}/>
          </button>
          {!collapsed && <div className="messages-user-posts">{group.posts.map(post=><article className="public-message" key={post.id}>
            <div className="public-message-head"><span className="messages-avatar small">{(post.sourceTitle||post.sourceUsername||account.username).slice(0,1).toUpperCase()}</span><div><strong>{post.sourceTitle||(post.sourceUsername?`@${post.sourceUsername}`:'Espace public')}</strong><small>{post.sourceUsername?`@${post.sourceUsername} · `:''}<LuCalendarDays size={12}/>{formatDate(post.at,true)}</small></div><span className="public-tag">{mode==='authored'?'AUTEUR ATTRIBUÉ':post.authorAttribution==='target'?'ÉCRIT PAR LA CIBLE':post.authorAttribution==='other'?'AUTRE AUTEUR':'AUTEUR INCONNU'}</span></div>
            <p className="public-message-text">{post.excerpt}</p>
            <div className="public-message-foot"><span>{mode==='authored'?'Publication attribuée au compte cible':post.authorAttribution==='target'?'Auteur : compte cible':post.authorAttribution==='other'?(post.authorUsername?'Auteur public : @'+post.authorUsername:'Auteur distinct de la cible'):'Auteur non identifié'}</span>{post.url&&<a href={post.url} target="_blank" rel="noreferrer">Ouvrir le message original <LuExternalLink size={13}/></a>}</div>
          </article>)}</div>}
        </section>;
      })}</div>}
    {mode==='mentions' && <p className="messages-disclaimer">Les résultats mentionnent le username cible. ORVYN distingue les publications attribuées à la cible, à un autre auteur et celles dont l’auteur ne peut pas être vérifié.</p>}
    </div>
  </Section>;
}
