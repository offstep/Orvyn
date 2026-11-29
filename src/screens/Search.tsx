import { useMemo, useState } from 'react';
import { LuExternalLink, LuSearch, LuShieldCheck } from 'react-icons/lu';
import { SEARCH_ENGINES, telegramQueries } from '../services/search';
import { cx } from '../components/ui';
import { PageHeader } from '../shell/Shell';

export function SearchScreen() {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'web' | 'telegram'>('telegram');
  const [engine, setEngine] = useState('google');
  const q = useMemo(() => {
    const base = query.trim();
    if (!base) return '';
    return scope === 'telegram' ? (telegramQueries(base)[0] ?? base) : base;
  }, [query, scope]);
  const open = (id: string) => {
    const item = SEARCH_ENGINES.find((e) => e.id === id);
    if (item && q) window.open(item.build(q), '_blank', 'noopener,noreferrer');
  };
  return (
    <>
      <PageHeader eyebrow="Sources publiques" title="Recherche" subtitle="Recoupez un nom ou un sujet sur plusieurs moteurs, sans prétendre accéder à des données privées." />
      <section className="panel pad search-panel">
        <label className="input-wrap big"><LuSearch size={20} /><input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && open(engine)} placeholder="@username, nom, mot-clé ou sujet" aria-label="Recherche" /></label>
        <div className="chips tight">
          <button className={cx('chip', scope === 'telegram' && 'active')} onClick={() => setScope('telegram')}>Telegram ciblé</button>
          <button className={cx('chip', scope === 'web' && 'active')} onClick={() => setScope('web')}>Web ouvert</button>
          <select value={engine} onChange={(e) => setEngine(e.target.value)} aria-label="Moteur">{SEARCH_ENGINES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select>
          <button className="btn primary" disabled={!q} onClick={() => open(engine)}><LuExternalLink size={16} /> Ouvrir</button>
        </div>
        {q && <p className="query-preview mono">{q}</p>}
      </section>
      <div className="panel-head loose"><h2>Multi-moteurs</h2></div>
      <div className="cards3">
        {SEARCH_ENGINES.map((e) => (
          <button key={e.id} className="panel link-card engine" disabled={!q} onClick={() => open(e.id)}>
            <h3>{e.label}</h3><p className="mono">{q || 'Saisissez une requête'}</p><span>Ouvrir <LuExternalLink size={14} /></span>
          </button>
        ))}
      </div>
      <p className="note soft"><LuShieldCheck size={15} /> Les moteurs affichent leurs résultats publics. ORVYN ne contourne aucun réglage de confidentialité et ne collecte ni connexion, ni chat privé, ni statut caché.</p>
    </>
  );
}
