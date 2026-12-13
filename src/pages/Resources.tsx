import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { LuUpload, LuFileJson, LuSearch, LuTrash2, LuRefreshCw, LuMessageSquare, LuHardDrive, LuShieldCheck } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { API_URL } from '../services/telegram-api';
import { supabase } from '../lib/supabase';

type Resource = { id: string; filename: string; size_bytes: number; message_count: number; processed_count?: number; progress_phase?: string | null; imported_at: string; status: string; error?: string | null };
type Message = { message_id: string | null; author_id: string | null; author: string | null; date: string | null; text: string; chat: string | null; reply_to: string | null };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Session ORVYN expirée. Reconnecte-toi.');
  const method = (init?.method || 'GET').toUpperCase();
  const retryable = method === 'GET';
  let response: Response | null = null;
  for (let attempt = 0; attempt < (retryable ? 3 : 1); attempt++) {
    try {
      response = await fetch(API_URL + path, { ...init, headers: { Authorization: 'Bearer ' + data.session.access_token, ...(init?.headers || {}) } });
    } catch {
      if (!retryable || attempt === 2) throw new Error('Le serveur ORVYN est momentanément injoignable. La page va réessayer ; vérifie ta connexion si le problème persiste.');
      await new Promise(resolve => window.setTimeout(resolve, 700 * (attempt + 1)));
      continue;
    }
    if (retryable && [502, 503, 504].includes(response.status) && attempt < 2) {
      await new Promise(resolve => window.setTimeout(resolve, 700 * (attempt + 1)));
      continue;
    }
    break;
  }
  if (!response) throw new Error('Impossible de joindre le serveur ORVYN.');
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || (response.status >= 500 ? 'Le serveur ORVYN rencontre une difficulté. Réessaie dans un instant.' : 'Une erreur est survenue.'));
  return payload as T;
}
const sizeLabel = (n: number) => n < 1024 * 1024 ? (n / 1024).toFixed(0) + ' Ko' : (n / 1024 / 1024).toFixed(1) + ' Mo';
const etaLabel = (seconds: number | null) => {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return 'Calcul du temps restant…';
  if (seconds < 60) return `Environ ${Math.max(1, Math.ceil(seconds))} s restantes`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? `Environ ${minutes} min restantes` : `Environ ${Math.floor(minutes / 60)} h ${minutes % 60} min restantes`;
};

export function ResourcesPage() {
  const [items, setItems] = useState<Resource[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [author, setAuthor] = useState('');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ sent: number; total: number; remainingSeconds: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const data = await request<{ resources: Resource[] }>('/resources');
    setItems(data.resources);
    if (selected && !data.resources.some((r) => r.id === selected)) setSelected(null);
  }, [selected]);

  useEffect(() => { refresh().catch((e) => setError(e.message)); }, [refresh]);
  useEffect(() => { if (!items.some((item) => item.status === 'indexing')) return; const timer = window.setInterval(() => { refresh().catch(() => undefined); }, 2000); return () => window.clearInterval(timer); }, [items, refresh]);

  const search = async (id = selected) => {
    if (!id || items.find((item) => item.id === id)?.status !== 'ready') return;
    setBusy(true); setError(null);
    try {
      const params = new URLSearchParams({ q: query, author, limit: '50' });
      const data = await request<{ total: number; messages: Message[] }>(`/resources/${id}/messages?${params}`);
      setMessages(data.messages); setTotal(data.total);
    } catch (e) { setError(e instanceof Error ? e.message : 'Recherche impossible.'); }
    finally { setBusy(false); }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 250 * 1024 * 1024) { setError('Fichier trop volumineux (limite : 250 Mo).'); return; }
    setBusy(true); setError(null); setNotice(null); setUploadProgress({ sent: 0, total: file.size, remainingSeconds: null });
    try {
      const listing = await request<{ uploads: Array<{ upload_id: string; filename: string; size_bytes: number; last_modified: number; chunk_size: number; uploaded_chunks: number[] }> }>('/resources/uploads');
      let session = listing.uploads.find((item) => item.filename === file.name && item.size_bytes === file.size && item.last_modified === file.lastModified);
      if (!session) {
        session = await request<{ upload_id: string; chunk_size: number; uploaded_chunks: number[] }>('/resources/uploads', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, size_bytes: file.size, last_modified: file.lastModified }),
        }).then((item) => ({ ...item, filename: file.name, size_bytes: file.size, last_modified: file.lastModified }));
      }
      if (!session) throw new Error('Impossible de créer la session de reprise.');
      const activeSession = session;
      const chunkSize = activeSession.chunk_size;
      const totalChunks = Math.ceil(file.size / chunkSize);
      const completed = new Set(activeSession.uploaded_chunks);
      let sentBytes = [...completed].reduce((sum, index) => sum + Math.min(chunkSize, file.size - index * chunkSize), 0);
      const initialSentBytes = sentBytes;
      const uploadStartedAt = Date.now();
      const estimateRemaining = (sent: number) => {
        const elapsedSeconds = (Date.now() - uploadStartedAt) / 1000;
        const newlySent = sent - initialSentBytes;
        if (newlySent < 64 * 1024 || elapsedSeconds < 1) return null;
        const bytesPerSecond = newlySent / elapsedSeconds;
        return bytesPerSecond > 0 ? (file.size - sent) / bytesPerSecond : null;
      };
      setUploadProgress({ sent: sentBytes, total: file.size, remainingSeconds: estimateRemaining(sentBytes) });
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError || !authData.session?.access_token) throw new Error('Session ORVYN expirée. Reconnecte-toi.');
      const accessToken = authData.session.access_token;
      const inFlight = new Map<number, number>();
      const updateProgress = () => {
        const activeBytes = [...inFlight.values()].reduce((sum, value) => sum + value, 0);
        const currentSent = Math.min(file.size, sentBytes + activeBytes);
        setUploadProgress({ sent: currentSent, total: file.size, remainingSeconds: estimateRemaining(currentSent) });
      };
      let nextIndex = 0;
      const sendChunk = (index: number) => new Promise<void>((resolve, reject) => {
        const chunk = file.slice(index * chunkSize, Math.min(file.size, (index + 1) * chunkSize));
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', API_URL + '/resources/uploads/' + activeSession.upload_id + '/chunks/' + index);
        xhr.setRequestHeader('Authorization', 'Bearer ' + accessToken);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = (progress) => {
          if (progress.lengthComputable) { inFlight.set(index, progress.loaded); updateProgress(); }
        };
        xhr.onerror = () => { inFlight.delete(index); reject(new Error('Connexion interrompue. Les blocs déjà envoyés sont conservés ; sélectionne à nouveau le même fichier pour reprendre.')); };
        xhr.onload = () => {
          inFlight.delete(index);
          if (xhr.status >= 200 && xhr.status < 300) {
            completed.add(index); sentBytes += chunk.size; updateProgress(); resolve();
          } else {
            let message = 'Échec de l’envoi du bloc ' + (index + 1) + '.';
            try { message = JSON.parse(xhr.responseText).detail || message; } catch {}
            reject(new Error(message));
          }
        };
        xhr.send(chunk);
      });
      const worker = async () => {
        while (nextIndex < totalChunks) {
          const index = nextIndex++;
          if (completed.has(index)) continue;
          await sendChunk(index);
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, totalChunks) }, () => worker()));
      const result = await request<{ id: string; filename: string; status: string }>('/resources/uploads/' + activeSession.upload_id + '/complete', { method: 'POST' });
      setUploadProgress({ sent: file.size, total: file.size, remainingSeconds: 0 });
      await refresh(); setSelected(result.id); setQuery(''); setAuthor(''); setMessages([]); setTotal(0);
      setNotice('Fichier reçu. Son indexation continue sur le serveur. Tu peux quitter cette page et revenir plus tard.');
    } catch (e) {
      setNotice('Les blocs déjà envoyés sont conservés. Pour reprendre, sélectionne à nouveau exactement le même fichier.');
      setError(e instanceof Error ? e.message : 'Import impossible.');
    } finally { setBusy(false); setUploadProgress(null); }
  };

  const reindex = async (resource: Resource) => {
    setBusy(true); setError(null); setNotice(null);
    try {
      await request('/resources/' + resource.id + '/reindex', { method: 'POST' });
      await refresh();
      setSelected(resource.id);
      setNotice('Nouvelle tentative d’indexation lancée.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Relance impossible.'); }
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
  const filteredItems = useMemo(() => {
    const term = libraryQuery.trim().toLocaleLowerCase('fr-FR');
    return term ? items.filter((item) => item.filename.toLocaleLowerCase('fr-FR').includes(term)) : items;
  }, [items, libraryQuery]);
  const readyCount = items.filter((item) => item.status === 'ready').length;
  const indexingCount = items.filter((item) => item.status === 'indexing').length;
  const totalMessages = items.reduce((sum, item) => sum + (item.message_count || 0), 0);
  return <div className="resources-page">
    <PageHeader eyebrow="Bibliothèque privée" title="Ressources" subtitle="Importe tes exports Telegram pour les rechercher et les analyser sans les renvoyer à chaque enquête."
      actions={<label className="btn primary resource-upload"><LuUpload size={17}/> Importer un export<input type="file" accept=".zip,.json,.html,.htm,application/zip,application/json,text/html" onChange={upload} disabled={busy}/></label>} />
    <div className="resource-assurance"><LuShieldCheck size={18}/><span>Ressources isolées par compte ORVYN. Le fichier original est conservé sur le stockage serveur privé jusqu’à sa suppression.</span></div>
    {uploadProgress && <div className="resource-upload-progress"><div className="resource-progress-head"><strong>Envoi vers ORVYN</strong><span>{sizeLabel(uploadProgress.sent)} / {sizeLabel(uploadProgress.total)} · {Math.round(uploadProgress.total ? uploadProgress.sent / uploadProgress.total * 100 : 0)}%</span></div><div className="resource-progress-track"><span style={{ width: (uploadProgress.total ? uploadProgress.sent / uploadProgress.total * 100 : 0) + '%' }}/></div><div className="resource-upload-eta"><strong>{uploadProgress.sent >= uploadProgress.total ? 'Envoi terminé' : etaLabel(uploadProgress.remainingSeconds)}</strong><small>Estimation basée sur le débit observé ; elle peut varier selon la connexion.</small></div><small>Les blocs envoyés sont sauvegardés. Si la connexion coupe, sélectionne à nouveau le même fichier pour reprendre.</small></div>}
    {notice && <div className="resource-notice">{notice}</div>}
    {error && <div className="resource-error">{error}</div>}
    <section className="panel resource-library">
      <div className="resource-library-heading"><div><span className="resource-kicker">ESPACE PRIVÉ</span><h2><LuHardDrive size={19}/> Ta bibliothèque</h2><p>Retrouve tes archives, suis leur traitement et explore les conversations indexées.</p></div><button className="icon-btn" onClick={() => refresh().catch(e => setError(e.message))} aria-label="Actualiser"><LuRefreshCw size={16}/></button></div>
      <div className="resource-overview">
        <div><strong>{items.length}</strong><span>Archives</span></div>
        <div><strong>{readyCount}</strong><span>Disponibles</span></div>
        <div><strong>{indexingCount}</strong><span>En traitement</span></div>
        <div><strong>{totalMessages.toLocaleString('fr-FR')}</strong><span>Messages indexés</span></div>
      </div>
      {items.length > 0 && <label className="resource-library-search"><LuSearch size={17}/><input value={libraryQuery} onChange={e => setLibraryQuery(e.target.value)} placeholder="Rechercher une archive par nom…"/></label>}
      {items.length === 0 ? <div className="resource-empty"><LuFileJson size={32}/><strong>Ta bibliothèque est vide</strong><p>Importe un export Telegram ZIP, JSON ou HTML. ORVYN conservera le fichier original dans ton espace privé.</p></div> :
        filteredItems.length === 0 ? <div className="resource-empty resource-empty-compact"><strong>Aucune archive trouvée</strong><p>Essaie avec un autre nom de fichier.</p></div> :
        <div className="resource-list">{filteredItems.map((r) => <div className={`resource-row ${selected === r.id ? 'active' : ''}`} key={r.id}>
          <button className="resource-main" onClick={() => { setSelected(r.id); setMessages([]); setTotal(0); }}>
            <span className="resource-file"><LuFileJson size={20}/></span><span className="resource-meta"><strong>{r.filename}</strong><small>{sizeLabel(r.size_bytes)} · {new Date(r.imported_at).toLocaleDateString('fr-FR')} · {r.status === 'indexing' ? (r.processed_count || 0).toLocaleString('fr-FR') + ' messages traités' : r.status === 'failed' ? 'Échec de l’indexation' : r.message_count.toLocaleString('fr-FR') + ' messages'}</small>
              <span className={`resource-status resource-status-${r.status}`}>{r.status === 'indexing' ? 'Indexation en cours' : r.status === 'failed' ? 'À vérifier' : 'Prête à explorer'}</span>
              {r.status === 'indexing' && <span className="resource-index-progress"><span className="resource-index-progress-fill"/></span>}
              {r.status === 'indexing' && <small className="resource-progress-phase">{r.progress_phase || 'Préparation du fichier'} · {Math.max(0, r.processed_count || 0).toLocaleString('fr-FR')} messages traités</small>}
              {r.status === 'failed' && r.error && <small className="resource-error-detail">Détail : {r.error}</small>}
            </span>
          </button>
          {r.status === 'failed' && <button className="icon-btn" onClick={() => reindex(r)} disabled={busy} aria-label="Relancer l’indexation" title="Relancer l’indexation"><LuRefreshCw size={17}/></button>}
          <button className="icon-btn resource-delete" onClick={() => remove(r)} aria-label="Supprimer la ressource"><LuTrash2 size={17}/></button>
        </div>)}</div>}
    </section>
    {active?.status === 'indexing' && <div className="resource-notice">Indexation en cours : {active.progress_phase || 'préparation'} · {(active.processed_count || 0).toLocaleString('fr-FR')} messages traités. Tu peux quitter cette page et revenir plus tard.</div>}
    {active?.status === 'ready' && <section className="panel resource-explorer">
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
