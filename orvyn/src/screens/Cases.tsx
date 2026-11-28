import { LuFolderOpen, LuLock, LuPlus } from 'react-icons/lu';
import { CardSkeleton, DemoBadge, EmptyState } from '../components/ui';
import { useStore } from '../store/store';
import { STATUS_LABEL, formatDate, relativeTime } from '../lib';

export function CasesScreen({ onOpen, onAdd }: { onOpen: (id: string) => void; onAdd: () => void }) {
  const { ready, db } = useStore();
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dossiers d'investigation</h1>
          <p>Un dossier confidentiel par compte public enregistré</p>
        </div>
        <button className="btn primary" onClick={onAdd}>
          <LuPlus size={20} /> Nouveau
        </button>
      </div>
      {!ready ? (
        <div className="stack">
          {[0, 1, 2].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : db.accounts.length === 0 ? (
        <EmptyState
          icon={LuFolderOpen}
          title="Aucun dossier ouvert"
          text="Chaque compte Telegram ajouté donne lieu à un dossier d'investigation."
          action={
            <button className="btn primary" onClick={onAdd}>
              <LuPlus size={20} /> Nouvelle investigation
            </button>
          }
        />
      ) : (
        <div className="folder-grid">
          {db.accounts.map((a, i) => (
            <button key={a.id} className="folder" onClick={() => onOpen(a.id)} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
              <span className="folder-tab">{a.caseNo}</span>
              <span className="folder-body">
                <span className="folder-stamp">
                  <LuLock size={12} /> Confidentiel
                </span>
                <strong>@{a.username}</strong>
                <span className="folder-line">Statut : {STATUS_LABEL[a.status]}</span>
                <span className="folder-line">Ouvert le {formatDate(a.openedAt)}</span>
                <span className="folder-line muted">{a.lastViewedAt ? `Consulté ${relativeTime(a.lastViewedAt)}` : 'Jamais consulté'}</span>
                {a.isDemo && <DemoBadge />}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
