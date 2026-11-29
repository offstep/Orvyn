import { useMemo, useState } from 'react';
import { LuScrollText } from 'react-icons/lu';
import { CardSkeleton, EmptyState, cx } from '../components/ui';
import { PageHeader } from '../shell/Shell';
import { LogRow } from '../components/LogRow';
import { useStore } from '../store/store';
import type { LogKind } from '../types';

type F = 'all' | LogKind;
const FILTERS: { id: F; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'observation', label: 'Observations' },
  { id: 'profil', label: 'Profils' },
  { id: 'publication', label: 'Publications' },
  { id: 'important', label: 'Importants' },
  { id: 'systeme', label: 'Système' },
];

export function JournalScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const { ready, db } = useStore();
  const [f, setF] = useState<F>('all');

  const groups = useMemo(() => {
    const items = [...db.log].filter((l) => f === 'all' || l.kind === f).sort((a, b) => +new Date(b.at) - +new Date(a.at));
    const map = new Map<string, typeof items>();
    items.forEach((l) => {
      const key = new Date(l.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      map.set(key, [...(map.get(key) ?? []), l]);
    });
    return [...map.entries()];
  }, [db.log, f]);

  return (
    <>
      <PageHeader eyebrow="Analyse" title="Activité" subtitle="Observations, changements de profil public, publications et événements importants, avec leurs sources." />
      <div className="chips">
        {FILTERS.map((x) => (
          <button key={x.id} className={cx('chip', f === x.id && 'active')} onClick={() => setF(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      {!ready ? (
        <div className="stack">
          {[0, 1, 2, 3].map((i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <EmptyState icon={LuScrollText} title="Journal vide" text="Aucune entrée pour ce filtre. Les nouvelles observations seront horodatées et sourcées ici." />
      ) : (
        groups.map(([day, items]) => (
          <section key={day} className="day-group">
            <h4>{day}</h4>
            <div className="card list-card">
              {items.map((l) => (
                <div key={l.id} className="log-block">
                  <LogRow entry={l} onOpen={l.accountId && db.accounts.some((a) => a.id === l.accountId) ? () => onOpen(l.accountId!) : undefined} />
                  <span className="log-source">
                    Source : {l.source} · {new Date(l.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}
