import { useMemo, useState } from 'react';
import { LuExternalLink, LuSearch, LuShieldCheck } from 'react-icons/lu';
import { SEARCH_ENGINES, telegramQueries } from '../services/search';
import { SectionTitle } from '../components/ui';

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
    const item = SEARCH_ENGINES.find(e => e.id === id);
    if (item && q) window.open(item.build(q), '_blank', 'noopener,noreferrer');
  };
  return (
    <section className="screen">
      <div className="screen-head"><div><div className="eyebrow">SOURCE DISCOVERY</div><h1>Recherche publique</h1><p>Recoupez une identité ou un sujet sur plusieurs moteurs sans prétendre accéder à des données privées.</p></div></div>
      <div className="card search-card">
        <div className="search-input-wrap"><LuSearch size={20} /><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => e.key === 'Enter' && open(engine)} placeholder="@username, nom, mot-clé ou sujet" /></div>
        <div className="search-controls"><button className={scope === 'telegram' ? 'chip active' : 'chip'} onClick={() => setScope('telegram')}>Telegram ciblé</button><button className={scope === 'web' ? 'chip active' : 'chip'} onClick={() => setScope('web')}>Web ouvert</button><select value={engine} onChange={e => setEngine(e.target.value)}>{SEARCH_ENGINES.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}</select></div>
        <button className="btn primary" disabled={!q} onClick={() => open(engine)}><LuExternalLink size={17} /> Ouvrir la recherche</button>
      </div>
      <SectionTitle>Multi-moteurs</SectionTitle>
      <div className="grid-2">{SEARCH_ENGINES.map(e => <button key={e.id} className="card action-row" disabled={!q} onClick={() => open(e.id)}><span className="icon-square"><LuSearch size={22} /></span><span className="action-text"><span className="action-title">{e.label}</span><span className="action-sub">{q || 'Saisissez une requête'}</span></span><LuExternalLink size={18} className="chev" /></button>)}</div>
      <div className="note"><LuShieldCheck size={16} /> Les moteurs ouvrent leurs résultats publics. ORVYN ne contourne pas les réglages de confidentialité et ne collecte pas de connexion, chat privé ou statut caché.</div>
    </section>
  );
}
