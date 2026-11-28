import { useState, type FormEvent } from 'react';
import { LuPlus, LuClock } from 'react-icons/lu';
import { Section, nowLocal, toIso } from '../shared';
import { formatDate } from '../../lib';
import { useStore } from '../../store/store';
import { useToast } from '../../components/ui';
import type { TgAccount } from '../../types';

export function TimelineTab({ account: a }: { account: TgAccount }) {
  const { addTimelineEvent } = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [at, setAt] = useState(nowLocal());
  const events = [...a.timeline].sort((x, y) => +new Date(y.at) - +new Date(x.at));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addTimelineEvent(a.id, { title: title.trim(), detail: detail.trim() || null, at: toIso(at) });
    toast('Événement ajouté à la chronologie');
    setTitle(''); setDetail(''); setAt(nowLocal()); setAdding(false);
  };

  return (
    <Section
      title="Chronologie"
      aside={<button className="btn ghost small" onClick={() => setAdding((v) => !v)}><LuPlus size={16} /> Événement</button>}
    >
      {adding && (
        <form className="inline-form" onSubmit={submit}>
          <label><span>Titre</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Changement de nom public constaté" /></label>
          <label><span>Date de l'événement</span><input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>
          <label><span>Détail (facultatif)</span><textarea rows={2} value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
          <p className="muted-text">La source sera enregistrée comme « Saisie analyste ».</p>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={() => setAdding(false)}>Annuler</button><button className="btn primary" disabled={!title.trim()}>Ajouter</button></div>
        </form>
      )}
      {events.length === 0 ? (
        <p className="muted-text">Indisponible — aucun événement enregistré.</p>
      ) : (
        <ol className="timeline">
          {events.map((ev, i) => (
            <li key={ev.id} style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
              <span className="tl-dot" />
              <div className="tl-card">
                <time>{formatDate(ev.at, true)}</time>
                <strong>{ev.title}</strong>
                {ev.detail && <p>{ev.detail}</p>}
                <div className="tl-meta">
                  <span><LuClock size={13} /> Observé le {formatDate(ev.observedAt, true)}</span>
                  <span>Source : {ev.source}</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
