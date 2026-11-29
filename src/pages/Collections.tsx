import { useState, type FormEvent } from 'react';
import { LuPlus, LuTrash2, LuLibrary, LuX, LuScale } from 'react-icons/lu';
import { useLibrary } from '../store/library';
import { useTelegram } from '../telegram/TelegramContext';
import { EmptyState, useToast } from '../components/ui';
import { GroupAvatar } from '../components/groupUi';
import { PageHeader } from '../shell/Shell';
import type { Group } from '../services/telegram-api';

export function CollectionsPage({ openGroup }: { openGroup: (g: Group) => void }) {
  const lib = useLibrary();
  const tg = useTelegram();
  const toast = useToast();
  const [name, setName] = useState('');
  const byId = new Map(tg.groups.map((g) => [g.id, g]));

  const add = (e: FormEvent) => { e.preventDefault(); if (!name.trim()) return; const c = lib.createCollection(name); setName(''); toast(`Collection « ${c.name} » créée`); };

  const stats = lib.collections.map((c) => {
    const gs = c.groupIds.map((id) => byId.get(id)).filter((g): g is Group => !!g);
    return { c, total: c.groupIds.length, known: gs.length, groups: gs.filter((g) => g.kind === 'group').length, channels: gs.filter((g) => g.kind === 'channel').length, pub: gs.filter((g) => g.username).length, priv: gs.filter((g) => !g.username).length };
  });

  return (
    <>
      <PageHeader eyebrow="Bibliothèque" title="Collections" subtitle="Regroupez des groupes par thème ou par projet. Stockées sur cet appareil." />
      <form className="panel pad create-row" onSubmit={add}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la nouvelle collection…" maxLength={40} aria-label="Nom de la collection" />
        <button className="btn primary" disabled={!name.trim()}><LuPlus size={16} /> Créer</button>
      </form>

      {lib.collections.length === 0 ? (
        <EmptyState icon={LuLibrary} title="Aucune collection" text="Créez une collection puis ajoutez-y des groupes depuis leur fiche dans « Groupes »." />
      ) : (
        <div className="cards2">
          {stats.map(({ c, total, known }) => (
            <section key={c.id} className="panel">
              <div className="panel-head">
                <h2>{c.name}</h2>
                <button className="icon-btn danger" aria-label={`Supprimer ${c.name}`} onClick={() => { lib.deleteCollection(c.id); toast('Collection supprimée'); }}><LuTrash2 size={17} /></button>
              </div>
              <div className="pad">
                {total === 0 ? <p className="muted-text">Collection vide. Ajoutez des groupes depuis leur fiche.</p> : (
                  <ul className="chip-list">
                    {c.groupIds.map((id) => { const g = byId.get(id); return (
                      <li key={id}>
                        {g ? <button className="mini-group" onClick={() => openGroup(g)}><GroupAvatar group={g} size={26} />{g.title}</button> : <span className="mini-group off" title={`ID ${id}`}>Groupe indisponible</span>}
                        <button className="x" aria-label="Retirer de la collection" onClick={() => lib.toggleInCollection(c.id, id)}><LuX size={14} /></button>
                      </li>); })}
                  </ul>
                )}
                {total > known && <p className="muted-text">{total - known} élément(s) non affiché(s) : Telegram n’est pas connecté ou le groupe n’est plus accessible.</p>}
              </div>
            </section>
          ))}
        </div>
      )}

      {stats.length >= 2 && (
        <section className="panel">
          <div className="panel-head"><h2><LuScale size={18} /> Comparer les collections</h2><span className="panel-sub">Statistiques agrégées</span></div>
          <div className="table-wrap">
            <table className="cmp">
              <thead><tr><th /> {stats.map((s) => <th key={s.c.id}>{s.c.name}</th>)}</tr></thead>
              <tbody>
                {([['Éléments', 'total'], ['Groupes', 'groups'], ['Chaînes', 'channels'], ['Publics', 'pub'], ['Privés', 'priv']] as const).map(([l, k]) => (
                  <tr key={k}><th>{l}</th>{stats.map((s) => <td key={s.c.id}>{tg.state === 'connected' || k === 'total' ? s[k] : '—'}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="foot-note pad">Comptages calculés uniquement sur les groupes réellement retournés par votre compte.</p>
        </section>
      )}
    </>
  );
}
