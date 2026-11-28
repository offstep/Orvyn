import { useMemo, useState } from 'react';
import { LuPlus, LuSearch, LuTrash2, LuFolderOpen, LuUsers, LuX, LuSend } from 'react-icons/lu';
import { Avatar, CardSkeleton, DemoBadge, EmptyState, cx } from '../components/ui';
import { useStore } from '../store/store';
import { STATUS_LABEL, UNAVAILABLE, formatDate } from '../lib';
import type { CaseStatus, TgAccount } from '../types';

type Filter = 'all' | CaseStatus;
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'ouvert', label: 'Ouverts' },
  { id: 'en_cours', label: 'En cours' },
  { id: 'en_attente', label: 'En attente' },
  { id: 'clos', label: 'Clos' },
];

export function AccountsScreen({ onAdd, onOpen, onDelete }: { onAdd: () => void; onOpen: (id: string) => void; onDelete: (a: TgAccount) => void }) {
  const { ready, db } = useStore();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^@/, '');
    return db.accounts.filter(
      (a) =>
        (filter === 'all' || a.status === filter) &&
        (!s || a.username.toLowerCase().includes(s) || (a.displayName ?? '').toLowerCase().includes(s) || (a.telegramId ?? '').includes(s) || a.caseNo.toLowerCase().includes(s)),
    );
  }, [db.accounts, q, filter]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Comptes Telegram</h1>
          <p>{db.accounts.length} compte(s) public(s) enregistré(s)</p>
        </div>
        <button className="btn primary" onClick={onAdd}>
          <LuPlus size={20} /> Ajouter
        </button>
      </div>

      <div className="search card">
        <LuSearch size={20} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un compte…" aria-label="Rechercher" />
        {q && (
          <button className="clear" onClick={() => setQ('')} aria-label="Effacer la recherche">
            <LuX size={18} />
          </button>
        )}
      </div>
      <div className="chips" role="tablist" aria-label="Filtrer par statut">
        {FILTERS.map((f) => (
          <button key={f.id} className={cx('chip', filter === f.id && 'active')} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {!ready ? (
        <div className="stack">
          {[0, 1, 2].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : db.accounts.length === 0 ? (
        <EmptyState
          icon={LuUsers}
          title="Aucun compte enregistré"
          text="Ajoutez un compte Telegram public avec son @username ou son lien t.me pour ouvrir un premier dossier."
          action={
            <button className="btn primary" onClick={onAdd}>
              <LuPlus size={20} /> Ajouter un compte
            </button>
          }
        />
      ) : list.length === 0 ? (
        <EmptyState icon={LuSearch} title="Aucun résultat" text="Aucun compte ne correspond à cette recherche ou à ce filtre." action={<button className="btn ghost" onClick={() => { setQ(''); setFilter('all'); }}>Réinitialiser</button>} />
      ) : (
        <div className="account-grid">
          {list.map((a, i) => (
            <article key={a.id} className="card account-card" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="account-top">
                <Avatar account={a} size={52} />
                <div className="account-id">
                  <h3>
                    @{a.username} {a.isDemo && <DemoBadge />}
                  </h3>
                  <span>{a.displayName ?? `Nom public : ${UNAVAILABLE.toLowerCase()}`}</span>
                </div>
                <span className={`status s-${a.status}`}>{STATUS_LABEL[a.status]}</span>
              </div>
              <dl className="meta">
                <div>
                  <dt>ID Telegram</dt>
                  <dd className={a.telegramId ? 'mono' : 'muted'}>{a.telegramId ?? UNAVAILABLE}</dd>
                </div>
                <div>
                  <dt>Ajouté le</dt>
                  <dd>{formatDate(a.addedAt)}</dd>
                </div>
                <div>
                  <dt>N° d'affaire</dt>
                  <dd className="mono">{a.caseNo}</dd>
                </div>
              </dl>
              <div className="account-actions">
                <button className="btn primary grow" onClick={() => onOpen(a.id)}>
                  <LuFolderOpen size={19} /> Ouvrir le dossier
                </button>
                <a className="round-btn light" href={`https://t.me/${a.username}`} target="_blank" rel="noreferrer" aria-label="Profil public Telegram" title="Profil public">
                  <LuSend size={18} />
                </a>
                <button className="round-btn light danger" onClick={() => onDelete(a)} aria-label={`Supprimer @${a.username}`} title="Supprimer">
                  <LuTrash2 size={18} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
