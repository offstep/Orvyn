import { useMemo, useState } from 'react';
import { LuSearch, LuExternalLink, LuMessageSquareText, LuCalendarDays, LuPenLine, LuAtSign } from 'react-icons/lu';
import { Section } from './shared';
import { formatDate } from '../lib';
import { api } from '../services/telegram-api';
import { useStore } from '../store/store';
import type { TgAccount, Post } from '../types';

type FeedMode = 'authored' | 'mentions';

export function MessagesTab({ account }: { account: TgAccount }) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<FeedMode>('authored');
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
    return [...activePosts].filter((post) => !q || post.excerpt.toLocaleLowerCase().includes(q))
      .sort((a,b)=>new Date(a.at).getTime()-new Date(b.at).getTime());
  }, [activePosts, query]);
  return <Section title="Publications Telegram" aside={<span className="messages-count">{activePosts.length} enregistrée(s)</span>}>
    <div className="message-switch" role="tablist" aria-label="Type de publication">
      <button role="tab" aria-selected={mode==='authored'} className={mode==='authored'?'active':''} onClick={()=>{setMode('authored');setQuery('');setCollectError(null);setCollectInfo(null);}}><LuPenLine size={15}/> Messages du compte <span>{account.authoredPosts?.length ?? 0}</span></button>
      <button role="tab" aria-selected={mode==='mentions'} className={mode==='mentions'?'active':''} onClick={()=>{setMode('mentions');setQuery('');setCollectError(null);setCollectInfo(null);}}><LuAtSign size={15}/> Mentions publiques <span>{account.posts?.length ?? 0}</span></button>
    </div>
    <div className="messages-intro"><div className="messages-avatar">{(account.displayName || account.username).slice(0,1).toUpperCase()}</div><div><strong>@{account.username}</strong><small>{mode==='authored'?'Messages de groupes publics attribués à cet utilisateur par Telegram.':'Publications publiques mentionnant ce username ; l’auteur est vérifié séparément.'}</small></div></div>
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
    {mode==='authored' && <p className="messages-disclaimer">Recherche limitée aux messages publics indexés où Telegram confirme ce compte comme auteur. Elle ne garantit pas un historique exhaustif de tous les groupes.</p>}
    <label className="messages-search"><LuSearch size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Rechercher dans les publications…"/></label>
    {messages.length===0 ? <div className="messages-empty"><span><LuMessageSquareText size={24}/></span><strong>{activePosts.length===0?'Aucune publication enregistrée':'Aucun résultat'}</strong><p>{activePosts.length===0?(mode==='authored'?'Lance une recherche pour trouver les messages publics dont Telegram confirme que ce compte est l’auteur.':'Lance une recherche pour trouver les publications publiques qui mentionnent ce compte.'):'Essaie avec un autre mot-clé.'}</p></div> :
      <div className="messages-feed">{messages.map(post=><article className="public-message" key={post.id}>
        <div className="public-message-head"><span className="messages-avatar small">{(post.sourceTitle||post.sourceUsername||account.username).slice(0,1).toUpperCase()}</span><div><strong>{post.sourceTitle||(post.sourceUsername?`@${post.sourceUsername}`:'Espace public')}</strong><small>{post.sourceUsername?`@${post.sourceUsername} · `:''}<LuCalendarDays size={12}/>{formatDate(post.at,true)}</small></div><span className="public-tag">{mode==='authored'?'AUTEUR CONFIRMÉ':post.authorAttribution==='target'?'ÉCRIT PAR LA CIBLE':post.authorAttribution==='other'?'AUTRE AUTEUR':'AUTEUR INCONNU'}</span></div>
        <p className="public-message-text">{post.excerpt}</p><div className="public-message-foot"><span>{mode==='authored'?'Publié par le compte cible':post.authorAttribution==='target'?'Auteur : compte cible':post.authorAttribution==='other'?(post.authorUsername?'Auteur public : @'+post.authorUsername:'Auteur distinct de la cible'):'Auteur non identifié'}</span>{post.url&&<a href={post.url} target="_blank" rel="noreferrer">Voir la source <LuExternalLink size={13}/></a>}</div>
      </article>)}</div>}
    {mode==='mentions' && <p className="messages-disclaimer">Les résultats de cette recherche mentionnent le username cible. ORVYN distingue les publications attribuées à la cible, à un autre auteur et celles dont l’auteur ne peut pas être vérifié.</p>}
  </Section>;
}
