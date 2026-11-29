import { useState, type FormEvent } from 'react';
import { LuStar, LuExternalLink, LuFolderPlus, LuFolderOpen, LuPlus, LuInfo, LuCheck } from 'react-icons/lu';
import type { Group } from '../services/telegram-api';
import { Modal, ModalHeader, useModalClose, useToast, cx } from './ui';
import { GroupAvatar, accessLabel, kindLabel, publicUrl } from './groupUi';
import { useLibrary } from '../store/library';
import { useStore } from '../store/store';
import { UNAVAILABLE } from '../lib';

export function GroupSheet({ group, onClose, onOpenDossier }: { group: Group; onClose: () => void; onOpenDossier: (id: string) => void }) {
  return <Modal onClose={onClose} variant="drawer" label={`Fiche du groupe ${group.title}`}><Body group={group} onOpenDossier={onOpenDossier} /></Modal>;
}

function Body({ group, onOpenDossier }: { group: Group; onOpenDossier: (id: string) => void }) {
  const close = useModalClose();
  const toast = useToast();
  const lib = useLibrary();
  const { db, addAccount } = useStore();
  const [newName, setNewName] = useState('');
  const url = publicUrl(group);
  const dossier = group.username ? db.accounts.find((a) => a.username.toLowerCase() === group.username!.toLowerCase()) : undefined;
  const fav = lib.isFavorite(group.id);

  const createCol = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const c = lib.createCollection(newName);
    lib.toggleInCollection(c.id, group.id);
    setNewName('');
    toast(`Ajouté à « ${c.name} »`);
  };

  const dossierAction = () => {
    if (!group.username) return;
    if (dossier) { close(); setTimeout(() => onOpenDossier(dossier.id), 200); return; }
    const acc = addAccount(group.username);
    toast(`Dossier ${acc.caseNo} ouvert`);
    close();
    setTimeout(() => onOpenDossier(acc.id), 200);
  };

  const rows: [string, string | null][] = [
    ['Type', kindLabel(group)],
    ['Accès', accessLabel(group)],
    ['Nom d’utilisateur', group.username ? `@${group.username}` : null],
    ['Identifiant Telegram', group.id],
    ['Membres', null],
    ['Description', null],
  ];

  return (
    <div className="gsheet">
      <ModalHeader title="Fiche du groupe" />
      <div className="gsheet-id">
        <GroupAvatar group={group} size={64} />
        <div>
          <h3>{group.title}</h3>
          <p>{kindLabel(group)} · {accessLabel(group)}</p>
        </div>
      </div>

      <div className="row-actions start">
        <button className={cx('btn', fav ? 'primary' : 'ghost')} onClick={() => { lib.toggleFavorite(group.id); toast(fav ? 'Retiré des favoris' : 'Ajouté aux favoris'); }}>
          <LuStar size={16} fill={fav ? 'currentColor' : 'none'} /> {fav ? 'Favori' : 'Ajouter aux favoris'}
        </button>
        {url && <a className="btn ghost" href={url} target="_blank" rel="noreferrer"><LuExternalLink size={16} /> Ouvrir sur Telegram</a>}
      </div>

      <dl className="kv">
        {rows.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd className={cx(!v && 'muted', k === 'Identifiant Telegram' && 'mono')}>{v ?? UNAVAILABLE}</dd></div>
        ))}
      </dl>
      <p className="note soft"><LuInfo size={15} /> Photo, description et nombre de membres s’afficheront dès que le serveur Telegram les fournira. Rien n’est estimé ni inventé.</p>

      <section className="gsheet-sec">
        <h4>Collections</h4>
        {lib.collections.length === 0 && <p className="muted-text">Aucune collection. Créez-en une ci-dessous.</p>}
        <div className="col-pick">
          {lib.collections.map((c) => {
            const on = c.groupIds.includes(group.id);
            return <button key={c.id} className={cx('chip', on && 'active')} onClick={() => lib.toggleInCollection(c.id, group.id)}>{on && <LuCheck size={14} />} {c.name}</button>;
          })}
        </div>
        <form className="inline-add" onSubmit={createCol}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nouvelle collection…" maxLength={40} />
          <button className="btn ghost" disabled={!newName.trim()}><LuPlus size={16} /> Créer</button>
        </form>
      </section>

      <section className="gsheet-sec">
        <h4>Dossier d’investigation</h4>
        {group.username ? (
          <button className="btn primary wide" onClick={dossierAction}>{dossier ? <LuFolderOpen size={17} /> : <LuFolderPlus size={17} />} {dossier ? 'Ouvrir le dossier existant' : 'Créer un dossier sur ce canal public'}</button>
        ) : (
          <p className="muted-text">Ce groupe est privé : aucun dossier de sources publiques ne peut être créé.</p>
        )}
      </section>
    </div>
  );
}
