import { useMemo, useState } from 'react';
import { LuSearch, LuRefreshCw, LuLayoutGrid, LuList, LuStar, LuUsers, LuPlug, LuX, LuTriangleAlert, LuChevronRight } from 'react-icons/lu';
import { useTelegram } from '../telegram/TelegramContext';
import { useLibrary } from '../store/library';
import { EmptyState, Skeleton, Spinner, cx } from '../components/ui';
import { GroupAvatar, accessLabel, kindLabel } from '../components/groupUi';
import { GroupSheet } from '../components/GroupSheet';
import { PageHeader } from '../shell/Shell';
import type { Group } from '../services/telegram-api';

type Kind = 'all' | 'group' | 'channel';
type Access = 'all' | 'public' | 'private';
type Sort = 'az' | 'za' | 'public';

export function GroupCard({ g, view, fav, onOpen, onFav }: { g: Group; view: 'grid' | 'list'; fav: boolean; onOpen: () => void; onFav: () => void }) {
  return (
    <article className={cx('group-card', view)}>
      <button className="group-main" onClick={onOpen}>
        <GroupAvatar group={g} size={view === 'grid' ? 52 : 44} />
        <span className="group-text">
          <strong>{g.title}</strong>
          <small>{g.username ? `@${g.username}` : 'Groupe privé'}</small>
        </span>
        <span className="tags"><i>{kindLabel(g)}</i><i className={g.username ? 'pub' : ''}>{accessLabel(g)}</i></span>
        <LuChevronRight size={18} className="chev" />
      </button>
      <button className={cx('star', fav && 'on')} onClick={onFav} aria-label={fav ? 'Retirer des favoris' : 'Ajouter aux favoris'} aria-pressed={fav}><LuStar size={18} fill={fav ? 'currentColor' : 'none'} /></button>
    </article>
  );
}

export function GroupsPage({ onConnect, onOpenDossier }: { onConnect: () => void; onOpenDossier: (id: string) => void }) {
  const tg = useTelegram();
  const lib = useLibrary();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [access, setAccess] = useState<Access>('all');
  const [onlyFav, setOnlyFav] = useState(false);
  const [sort, setSort] = useState<Sort>('az');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [open, setOpen] = useState<Group | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^@/, '');
    const out = tg.groups.filter((g) =>
      (kind === 'all' || g.kind === kind) &&
      (access === 'all' || (access === 'public') === !!g.username) &&
      (!onlyFav || lib.isFavorite(g.id)) &&
      (!s || g.title.toLowerCase().includes(s) || (g.username ?? '').toLowerCase().includes(s)));
    return out.sort((a, b) => sort === 'za' ? b.title.localeCompare(a.title, 'fr') : sort === 'public' ? (Number(!!b.username) - Number(!!a.username)) || a.title.localeCompare(b.title, 'fr') : a.title.localeCompare(b.title, 'fr'));
  }, [tg.groups, q, kind, access, onlyFav, sort, lib.favorites]);

  const counts = { all: tg.groups.length, group: tg.groups.filter((g) => g.kind === 'group').length, channel: tg.groups.filter((g) => g.kind === 'channel').length };
  const actions = tg.state === 'connected' ? (
    <button className="btn ghost" onClick={() => void tg.loadGroups()} disabled={tg.groupsLoading}>{tg.groupsLoading ? <Spinner /> : <LuRefreshCw size={16} />} Actualiser</button>
  ) : null;

  return (
    <>
      <PageHeader eyebrow="Communautés" title="Groupes" subtitle="Les groupes et chaînes accessibles depuis votre compte Telegram connecté." actions={actions} />

      {tg.state === 'checking' && <div className="group-grid">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="card skeleton-card"><Skeleton h={52} w={52} r={16} /><div style={{ flex: 1, display: 'grid', gap: 10 }}><Skeleton h={14} w="60%" /><Skeleton h={11} w="40%" /></div></div>)}</div>}

      {tg.state === 'unreachable' && (
        <EmptyState icon={LuTriangleAlert} title="Serveur Telegram injoignable" text={tg.error ?? 'Impossible de joindre le serveur pour le moment.'} action={<button className="btn primary" onClick={() => void tg.refresh()}><LuRefreshCw size={16} /> Réessayer</button>} />
      )}

      {tg.state === 'disconnected' && (
        <EmptyState icon={LuPlug} title="Aucun compte Telegram connecté" text="Connectez votre compte pour afficher les groupes et chaînes auxquels vous avez accès. Aucun message privé n’est lu." action={<button className="btn primary big" onClick={onConnect}>Connecter mon compte Telegram</button>} />
      )}

      {tg.state === 'connected' && (
        <>
          {tg.error && <p className="form-error" role="alert">{tg.error}</p>}
          <div className="toolbar">
            <label className="search-box"><LuSearch size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un nom ou @username…" aria-label="Rechercher un groupe" />{q && <button onClick={() => setQ('')} aria-label="Effacer"><LuX size={16} /></button>}</label>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Trier">
              <option value="az">Nom A → Z</option><option value="za">Nom Z → A</option><option value="public">Publics d’abord</option>
            </select>
            <div className="view-toggle" role="group" aria-label="Affichage">
              <button className={cx(view === 'grid' && 'active')} onClick={() => setView('grid')} aria-label="Cartes"><LuLayoutGrid size={17} /></button>
              <button className={cx(view === 'list' && 'active')} onClick={() => setView('list')} aria-label="Liste"><LuList size={17} /></button>
            </div>
          </div>
          <div className="chips">
            {([['all', `Tous · ${counts.all}`], ['group', `Groupes · ${counts.group}`], ['channel', `Chaînes · ${counts.channel}`]] as const).map(([id, l]) => <button key={id} className={cx('chip', kind === id && 'active')} onClick={() => setKind(id)}>{l}</button>)}
            <span className="chips-sep" />
            {([['all', 'Tout accès'], ['public', 'Publics'], ['private', 'Privés']] as const).map(([id, l]) => <button key={id} className={cx('chip', access === id && 'active')} onClick={() => setAccess(id)}>{l}</button>)}
            <button className={cx('chip', onlyFav && 'active')} onClick={() => setOnlyFav((v) => !v)}><LuStar size={13} /> Favoris</button>
          </div>

          {tg.groupsLoading && tg.groups.length === 0 ? (
            <div className="group-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="card skeleton-card"><Skeleton h={52} w={52} r={16} /><div style={{ flex: 1 }}><Skeleton h={14} w="60%" /></div></div>)}</div>
          ) : tg.groups.length === 0 ? (
            <EmptyState icon={LuUsers} title="Aucun groupe retourné" text="Le serveur n’a retourné aucun groupe ni aucune chaîne pour ce compte." />
          ) : list.length === 0 ? (
            <EmptyState icon={LuSearch} title="Aucun résultat" text="Aucun groupe ne correspond à ces filtres." action={<button className="btn ghost" onClick={() => { setQ(''); setKind('all'); setAccess('all'); setOnlyFav(false); }}>Réinitialiser les filtres</button>} />
          ) : (
            <div className={cx('group-grid', view)}>
              {list.map((g, i) => <div key={g.id} className="rise" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}><GroupCard g={g} view={view} fav={lib.isFavorite(g.id)} onOpen={() => setOpen(g)} onFav={() => lib.toggleFavorite(g.id)} /></div>)}
            </div>
          )}
          <p className="foot-note">{list.length} résultat(s) sur {tg.groups.length}. Photo, description et membres : indisponibles tant que le serveur ne les fournit pas.</p>
        </>
      )}
      {open && <GroupSheet group={open} onClose={() => setOpen(null)} onOpenDossier={onOpenDossier} />}
    </>
  );
}
