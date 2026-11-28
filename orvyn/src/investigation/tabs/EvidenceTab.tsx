import { useState, type FormEvent } from 'react';
import { LuPlus, LuCamera, LuLink, LuFileText, LuExternalLink, LuImage } from 'react-icons/lu';
import { Reliability_, Section } from '../shared';
import { RELIABILITY_LABEL, formatDate } from '../../lib';
import { useStore } from '../../store/store';
import { useToast } from '../../components/ui';
import type { EvidenceKind, Reliability, TgAccount } from '../../types';

const KIND = { capture: { label: 'Capture', Icon: LuCamera }, lien: { label: 'Lien source', Icon: LuLink }, document: { label: 'Document', Icon: LuFileText } } as const;

export function EvidenceTab({ account: a }: { account: TgAccount }) {
  const { addEvidence } = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<EvidenceKind>('lien');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [rel, setRel] = useState<Reliability>('unverified');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (url.trim() && !/^https?:\/\/\S+$/i.test(url.trim())) return setErr('Le lien doit commencer par http:// ou https://');
    addEvidence(a.id, { kind, title: title.trim(), url: url.trim() || null, reliability: rel, note: note.trim() || null });
    toast('Élément de preuve ajouté');
    setTitle(''); setUrl(''); setNote(''); setRel('unverified'); setErr(null); setAdding(false);
  };

  return (
    <Section title="Éléments de preuve" aside={<button className="btn ghost small" onClick={() => setAdding((v) => !v)}><LuPlus size={16} /> Ajouter</button>}>
      {adding && (
        <form className="inline-form" onSubmit={submit}>
          <div className="seg">
            {(Object.keys(KIND) as EvidenceKind[]).map((k) => (
              <button type="button" key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{KIND[k].label}</button>
            ))}
          </div>
          <label><span>Intitulé</span><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Capture de la bio publique" /></label>
          <label><span>Lien source (facultatif)</span><input value={url} onChange={(e) => { setUrl(e.target.value); setErr(null); }} placeholder="https://…" inputMode="url" /></label>
          <label><span>Fiabilité</span>
            <select value={rel} onChange={(e) => setRel(e.target.value as Reliability)}>
              {(Object.keys(RELIABILITY_LABEL) as Reliability[]).reverse().map((r) => <option key={r} value={r}>{RELIABILITY_LABEL[r]}</option>)}
            </select>
          </label>
          <label><span>Note (facultatif)</span><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          {err && <p className="form-error">{err}</p>}
          <p className="muted-text">Les fichiers joints seront disponibles avec le stockage Supabase.</p>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={() => setAdding(false)}>Annuler</button><button className="btn primary" disabled={!title.trim()}>Ajouter</button></div>
        </form>
      )}
      {a.evidence.length === 0 ? (
        <p className="muted-text">Indisponible — aucun élément de preuve n'a été versé au dossier.</p>
      ) : (
        <ul className="evidence-list">
          {a.evidence.map((ev, i) => {
            const { Icon, label } = { Icon: KIND[ev.kind].Icon, label: KIND[ev.kind].label };
            return (
              <li key={ev.id} className="evidence" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
                <span className="evidence-thumb" title={ev.kind === 'capture' ? 'Aperçu indisponible' : label}>
                  {ev.kind === 'capture' ? <LuImage size={22} strokeWidth={1.4} /> : <Icon size={22} strokeWidth={1.5} />}
                </span>
                <div className="evidence-main">
                  <strong>{ev.title}</strong>
                  <small>{label} · collecté le {formatDate(ev.collectedAt, true)}</small>
                  {ev.note && <p>{ev.note}</p>}
                  <div className="evidence-foot">
                    <Reliability_ value={ev.reliability} />
                    {ev.url && <a className="link" href={ev.url} target="_blank" rel="noreferrer">Source <LuExternalLink size={13} /></a>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
