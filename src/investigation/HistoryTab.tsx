import { LuBookOpen, LuCalendarDays, LuFileArchive, LuMessageSquareText } from 'react-icons/lu';
import type { TgAccount } from '../types';

export function HistoryTab({ account }: { account: TgAccount }) {
  const pages = account.historyPages ?? [];
  if (!pages.length) return (
    <div className="messages-empty">
      <span><LuBookOpen size={22} /></span>
      <strong>Aucune page d’histoire</strong>
      <p>Les pages narratives enregistrées dans ce dossier apparaîtront ici.</p>
    </div>
  );

  return (
    <div className="tab-content">
      <div className="section-head">
        <div>
          <span className="eyebrow">DOSSIER · HISTOIRE</span>
          <h2>Histoire</h2>
          <p className="muted">Pages narratives rattachées à ce dossier.</p>
        </div>
        <span className="messages-count">{pages.length} page{pages.length > 1 ? 's' : ''}</span>
      </div>
      {pages.map((page) => (
        <article key={page.id} className="section" style={{ marginTop: 16 }}>
          <div className="section-head">
            <div>
              <span className="eyebrow">ÉPISODE DOCUMENTÉ</span>
              <h2>{page.title}</h2>
            </div>
            <span className="status s-en_cours">Archivé</span>
          </div>
          <div className="messages-intro">
            <div className="messages-avatar"><LuBookOpen size={19} /></div>
            <div>
              <strong>{page.dateLabel}</strong>
              <small>{page.summary}</small>
            </div>
          </div>
          {page.sections.map((section, index) => (
            <div key={index} style={{ marginTop: 18 }}>
              <h3 style={{ fontSize: 14, marginBottom: 7 }}>{section.heading}</h3>
              <p style={{ color: 'var(--text-2)', fontSize: 13.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{section.body}</p>
            </div>
          ))}
          <div className="section" style={{ marginTop: 20, background: 'var(--bg-2)' }}>
            <span className="eyebrow">RÉFÉRENCES DE SOURCE</span>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12 }}><LuFileArchive size={15} />{page.source.archive}</p>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12 }}><LuMessageSquareText size={15} />{page.source.conversation}</p>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 12 }}><LuCalendarDays size={15} />Messages {page.source.messageRange} · {page.source.date}</p>
            <p className="muted" style={{ marginTop: 8, fontSize: 11 }}>Resource ID : {page.source.resourceId}</p>
          </div>
          <p className="messages-disclaimer" style={{ marginTop: 16 }}>{page.note}</p>
        </article>
      ))}
    </div>
  );
}
