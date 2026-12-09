import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LuUsers, LuMegaphone, LuRefreshCw, LuSearch, LuMessageSquare, LuLock, LuRadioTower } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { EmptyState, Spinner } from '../components/ui';
import { api } from '../services/telegram-api';

type TelegramGroup = { id: string; title: string; username: string | null; kind: 'group' | 'channel'; participants_count: number | null; unread_count: number };
type GroupMessage = { id: string; date: string | null; text: string; sender_id: string | null; sender: string | null };

export function GroupsPage() {
  const [groups, setGroups] = useState<TelegramGroup[]>([]);
  const [selected, setSelected] = useState<TelegramGroup | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ groups: TelegramGroup[]; count: number }>('/telegram/groups');
      setGroups(data.groups);
      setSelected(current => current ? data.groups.find(group => group.id === current.id) ?? null : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger les groupes Telegram.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: query, limit: '50' });
      const data = await api<{ messages: GroupMessage[] }>('/telegram/groups/' + encodeURIComponent(selected.id) + '/messages?' + params.toString());
      setMessages(data.messages);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recherche impossible dans ce groupe.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="groups-page">
    <PageHeader eyebrow="Telegram · Espaces accessibles" title="Groupes & chaînes" subtitle="Retrouvez les groupes et chaînes présents dans les conversations de votre compte Telegram connecté." actions={<button className="btn ghost" onClick={() => void refresh()} disabled={loading}><LuRefreshCw size={16}/> Actualiser</button>} />
    <div className="note soft"><LuLock size={16}/> ORVYN affiche uniquement les groupes et chaînes auxquels votre compte Telegram a déjà accès. Aucun groupe n'est rejoint automatiquement. Les messages restent consultables dans votre espace privé.</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="groups-toolbar"><strong>{loading ? 'Chargement…' : groups.length + ' espace(s) trouvé(s)'}</strong><span className="muted-text">Groupes et chaînes · compte connecté</span></div>
    {loading ? <div className="resource-empty"><Spinner size={28}/><p>Synchronisation des conversations Telegram…</p></div> :
      groups.length === 0 ? <EmptyState icon={LuUsers} title="Aucun groupe détecté" text="Vérifiez que le bon compte Telegram est connecté et qu'il est membre de groupes ou abonné à des chaînes." action={<button className="btn ghost" onClick={() => void refresh()}>Réessayer</button>}/> :
      <div className="groups-grid">{groups.map(group => <button key={group.id} className={'group-card ' + (selected?.id === group.id ? 'active' : '')} onClick={() => { setSelected(group); setMessages([]); setQuery(''); }}>
        <span className="group-card-icon">{group.kind === 'group' ? <LuUsers size={20}/> : <LuMegaphone size={20}/>}</span>
        <span className="group-card-copy"><strong>{group.title}</strong><small>{group.username ? '@' + group.username : 'Espace privé'} · {group.participants_count ? group.participants_count.toLocaleString('fr-FR') + ' membres/abonnés' : group.kind === 'group' ? 'Groupe' : 'Chaîne'}</small><span className="group-kind">{group.kind === 'group' ? 'Groupe' : 'Chaîne'}</span></span>
        <LuRadioTower size={16}/>
      </button>)}</div>}
    {selected && <section className="panel resource-explorer">
      <div className="panel-head"><h2><LuMessageSquare size={18}/> Messages · {selected.title}</h2><span className="panel-sub">{messages.length} résultat(s)</span></div>
      <form className="group-search" onSubmit={search}>
        <label className="input-wrap"><LuSearch size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Rechercher un mot ou une expression…"/></label>
        <button className="btn primary" disabled={busy}>{busy ? <Spinner/> : <LuSearch size={16}/>} Rechercher</button>
      </form>
      {messages.length === 0 ? <p className="resource-hint">Lancez une recherche pour afficher les messages accessibles dans cet espace.</p> :
        <div className="group-messages">{messages.map(message => <article className="group-message" key={message.id}><div className="group-message-head"><strong>{message.sender || (message.sender_id ? 'Utilisateur ' + message.sender_id : 'Auteur indisponible')}</strong><small>{message.date ? new Date(message.date).toLocaleString('fr-FR') : 'Date indisponible'}</small></div><p>{message.text}</p></article>)}</div>}
    </section>}
  </div>;
}
