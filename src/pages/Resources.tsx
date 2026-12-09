import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { LuUploadCloud, LuFileJson, LuSearch, LuTrash2, LuRefreshCw, LuMessageSquare, LuHardDrive, LuShieldCheck } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { API_URL } from '../services/telegram-api';
import { supabase } from '../lib/supabase';

type Resource = { id: string; filename: string; size_bytes: number; message_count: number; imported_at: string; status: string };
type Message = { message_id: string | null; author_id: string | null; author: string | null; date: string | null; text: string; chat: string | null; reply_to: string | null };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Session ORVYN expirée. Reconnecte-toi.');
  const response = await fetch(API_URL + path, { ...init, headers: { Authorization: 'Bearer ' + data.session.access_token, ...(init?.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || 'Une erreur est survenue.');
  return payload as T;
}
const sizeLabel = (n: number) => n < 1024 * 1024 ? (n / 1024).toFixed(0) + ' Ko' : (n / 1024 / 1024).toFixed(1) + ' Mo';

export function ResourcesPage() {
  const [items, setItems] = useState<Resource[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [author, setAuthor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const data = await request<{ resources: Resource[] }>('/resources');
    setItems(data.resources);
    if (selected && !data.resources.some((r) => r.id === selected)) setSelected(null);
  }, [selected]);

  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);

  const search = async (id = selected) => {
    if (!id) return;
    setBusy(true); setError(null);
    try {
      const params = new URLSearchParams({ q: query, author, limit: '50' });
      const data = await request<{ total: number; messages: Message[] }>(`/resources/${id}/messages?${params}`);
      setMessages(data.messages); setTotal(data.total);
    } catch (e) { setError(e instanceof Error ? e.message : 'Recherche impossible.'); }
    finally { setBusy(false); }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true); setError(null); setNotice('Import et indexation en cours…');
    try {
      const body = new FormData(); body.append('file', file);
      const data = await request<{ id: string; message_count: number; filename: string }>('/resources', { method: 'POST', body });
      await refresh(); setSelected(data.id); setQuery(''); setAuthor('');
      setNotice(`${data.message_count.toLocaleString('fr-FR')} messages indexés depuis ${data.filename}.`);
      setMessages([]); setTotal(0);
    } catch (e) { setNotice(null); setError(e instanceof Error ? e.message : 'Import impossible.'); }
    finally { setBusy(false); }
  };

  const remove = async (resource: Resource) => {
    if (!window.confirm(`Supprimer « ${resource.filename} », son fichier original et tous ses messages indexés ?`)) return;
    setBusy(true); setError(null);
    try { await request(`/resources/${resource.id}`, { method: 'DELETE' }); if (selected === resource.id) { setSelected(null); setMessages([]); setTotal(0); } await refresh(); setNotice('Ressource et index supprimés.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Suppression impossible.'); }
    finally { setBusy(false); }
  };

  const active = items.find((r) => r.id === selected);
  return <div className="resources-page">
    <PageHeader eyebrow="Bibliothèque privée" title="Ressources" subtitle="Importe tes exports Telegram pour les rechercher et les analyser sans les renvoyer à chaque enquête."
      actions={<label className="btn primary resource-upload"><LuUploadCloud size={17}/> Importer un export<input type="file" accept=".json,.zip,application/json,application/zip" onChange={upload} disabled={busy}/></label>} />
    <div className="resource-assurance"><LuShieldCheck size={18}/><span>Ressources isolées par compte ORVYN. Le fichier original est conservé sur le stockage serveur privé jusqu’à sa suppression.</span></div>
    {notice && <div className="resource-notice">{notice}</div>}
    {error && <div className="resource-error">{error}</div>}
    <section className="panel resource-library">
      <div className="panel-head"><h2><LuHardDrive size={18}/> Bibliothèque d’exports</h2><button className="icon-btn" onClick={() => refresh().catch(e => setError(e.message))} aria-label="Actualiser"><LuRefreshCw size={16}/></button></div>
      {items.length === 0 ? <div className="resource-empty"><LuFileJson size={32}/><strong>Aucune ressource importée</strong><p>Ajoute un export JSON Telegram ou un ZIP contenant result.json. Taille maximale : 250 Mo.</p></div> :
        <div className="resource-list">{items.map((r) => <div className={`resource-row ${selected === r.id ? 'active' : ''}`} key={r.id}>
          <button className="resource-main" onClick={() => { setSelected(r.id); setMessages([]); setTotal(0); }}>
            <span className="resource-file"><LuFileJson size={20}/></span><span className="resource-meta"><strong>{r.filename}</strong><small>{sizeLabel(r.size_bytes)} · {r.message_count.toLocaleString('fr-FR')} messages · {new Date(r.imported_at).toLocaleDateString('fr-FR')}</small></span>
          </button>
          <button className="icon-btn resource-delete" onClick={() => remove(r)} aria-label="Supprimer la ressource"><LuTrash2 size={17}/></button>
        </div>)}</div>}
    </section>
    {active && <section className="panel resource-explorer">
      <div className="panel-head"><h2><LuMessageSquare size={18}/> Explorer les messages</h2><span className="panel-sub">{total.toLocaleString('fr-FR')} résultat(s)</span></div>
      <form className="resource-search" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <label className="input-wrap"><LuSearch size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Mot-clé dans le message"/></label>
        <input className="resource-author" value={author} onChange={e => setAuthor(e.target.value)} placeholder="Auteur ou identifiant"/>
        <button className="btn primary" disabled={busy}><LuSearch size={16}/> Rechercher</button>
      </form>
      {messages.length === 0 ? <p className="resource-hint">Lance une recherche pour afficher les messages indexés. Les identifiants d’auteur ne sont affichés que lorsqu’ils existent dans l’export.</p> :
        <div className="resource-messages">{messages.map((m, i) => <article className="resource-message" key={m.message_id || i}>
          <div><strong>{m.author || 'Auteur non renseigné'}</strong><small>{m.author_id ? 'ID : ' + m.author_id : 'Identifiant auteur absent'} · {m.date || 'Date absente'}{m.chat ? ' · ' + m.chat : ''}</small></div>
          <p>{m.text || '[Message sans texte]'}</p>{m.reply_to && <small>Réponse au message {m.reply_to}</small>}
        </article>)}</div>}
    </section>}
    <p className="foot-note">Les résultats reflètent uniquement les données présentes dans l’export. L’indexation ne permet pas de connaître les visiteurs d’un profil Telegram ni de reconstituer les messages absents.</p>
  </div>;
}
