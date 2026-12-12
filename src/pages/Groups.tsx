import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LuUsers, LuRefreshCw, LuSearch, LuMessageSquare, LuLock, LuRadioTower, LuHistory } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { EmptyState, Spinner } from '../components/ui';
import { api } from '../services/telegram-api';

type TelegramGroup = { id: string; title: string; username: string | null; kind: 'group'; participants_count: number | null; unread_count: number };
type GroupMessage = { id: string; date: string | null; text: string; sender_id: string | null; sender: string | null };

export function GroupsPage() {
  const [groups, setGroups] = useState<TelegramGroup[]>([]);
  const [selected, setSelected] = useState<TelegramGroup | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyCursor, setHistoryCursor] = useState<number | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [historyStarted, setHistoryStarted] = useState(false);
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

  const loadHistory = useCallback(async (group: TelegramGroup, beforeId: number | null, reset: boolean) => {
    setHistoryBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (beforeId !== null) params.set('before_id', String(beforeId));
      const data = await api<{ messages: GroupMessage[]; next_before_id: number | null; has_more: boolean }>(
        '/telegram/groups/' + encodeURIComponent(group.id) + '/history?' + params.toString()
      );
      setMessages(current => {
        const base = reset ? [] : current;
        const seen = new Set(base.map(message => message.id));
        return [...base, ...data.messages.filter(message => !seen.has(message.id))];
      });
      setHistoryCursor(data.next_before_id);
      setHasMoreHistory(data.has_more && data.next_before_id !== null);
      setHistoryStarted(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de récupérer cet historique Telegram.');
    } finally {
      setHistoryBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!selected) return;
    setMessages([]);
    setHistoryCursor(null);
    setHasMoreHistory(false);
    setHistoryStarted(false);
    setQuery('');
    void loadHistory(selected, null, true);
  }, [selected, loadHistory]);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const params = new URLSearchParams({ q: query, limit: '100' });
      const data = await api<{ messages: GroupMessage[] }>('/telegram/groups/' + encodeURIComponent(selected.id) + '/messages?' + params.toString());
      setMessages(data.messages);
      setHistoryCursor(null);
      setHasMoreHistory(false);
      setHistoryStarted(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recherche impossible dans ce groupe.');
    } finally {
      setBusy(false);
    }
  };

  return <div className="groups-page">
    <PageHeader eyebrow="Telegram · Espaces accessibles" title="Groupes Telegram" subtitle="Retrouvez tous les groupes auxquels votre compte Telegram connecté a accès, puis parcourez leur historique." actions={<button className="btn ghost" onClick={() => void refresh()} disabled={loading}><LuRefreshCw size={16}/> Actualiser</button>} />
    <div className="note soft"><LuLock size={16}/> ORVYN affiche uniquement les groupes dont votre compte est membre. Les messages sont chargés depuis Telegram par pages de 100, sans ajouter de bot aux groupes.</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="groups-toolbar"><strong>{loading ? 'Chargement…' : groups.length + ' groupe(s) trouvé(s)'}</strong><span className="muted-text">Compte Telegram connecté</span></div>
    {loading ? <div className="resource-empty"><Spinner size={28}/><p>Synchronisation de tous vos groupes Telegram…</p></div> :
      groups.length === 0 ? <EmptyState icon={LuUsers} title="Aucun groupe détecté" text="Vérifiez que le bon compte Telegram est connecté et qu'il est membre de groupes." action={<button className="btn ghost" onClick={() => void refresh()}>Réessayer</button>}/> :
      <div className="groups-grid">{groups.map(group => <button key={group.id} className={'group-card ' + (selected?.id === group.id ? 'active' : '')} onClick={() => setSelected(group)}>
        <span className="group-card-icon"><LuUsers size={20}/></span>
        <span className="group-card-copy"><strong>{group.title}</strong><small>{group.username ? '@' + group.username : 'Groupe privé'} · {group.participants_count ? group.participants_count.toLocaleString('fr-FR') + ' membres' : 'Groupe'}</small><span className="group-kind">Groupe</span></span>
        <LuRadioTower size={16}/>
      </button>)}</div>}
    {selected && <section className="panel resource-explorer">
      <div className="panel-head"><h2><LuMessageSquare size={18}/> {historyStarted ? 'Historique' : 'Messages'} · {selected.title}</h2><span className="panel-sub">{messages.length} message(s)</span></div>
      <form className="group-search" onSubmit={search}>
        <label className="input-wrap"><LuSearch size={17}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Rechercher un mot ou une expression…"/></label>
        <button className="btn primary" disabled={busy}>{busy ? <Spinner/> : <LuSearch size={16}/>} Rechercher</button>
      </form>
      {messages.length === 0 ? <p className="resource-hint">{historyBusy ? 'Récupération des messages accessibles…' : 'Aucun message textuel disponible dans cette page.'}</p> :
        <div className="group-messages">{messages.map(message => <article className="group-message" key={message.id}><div className="group-message-head"><strong>{message.sender || (message.sender_id ? 'Utilisateur ' + message.sender_id : 'Auteur indisponible')}</strong><small>{message.date ? new Date(message.date).toLocaleString('fr-FR') : 'Date indisponible'}</small></div><p>{message.text}</p></article>)}</div>}
      {historyStarted && !query.trim() && <div className="resource-hint">
        {hasMoreHistory ? <button className="btn ghost" disabled={historyBusy || historyCursor === null} onClick={() => selected && void loadHistory(selected, historyCursor, false)}>
          {historyBusy ? <Spinner/> : <LuHistory size={16}/>} Charger les 100 messages plus anciens
        </button> : <span>{messages.length > 0 ? 'Fin de l’historique accessible atteinte.' : 'Aucun ancien message textuel disponible.'}</span>}
      </div>}
    </section>}
  </div>;
}
