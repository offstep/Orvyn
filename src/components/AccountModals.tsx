import { useState, type FormEvent } from 'react';
import { LuAtSign, LuTriangleAlert, LuShieldCheck, LuLock } from 'react-icons/lu';
import type { TgAccount } from '../types';
import { parseUsername, profileUrl } from '../lib';
import { Modal, ModalHeader, useModalClose, useToast, Avatar } from './ui';
import { useStore } from '../store/store';

export function AddAccountModal({ onClose, onCreated }: { onClose: () => void; onCreated: (a: TgAccount) => void }) {
  return (
    <Modal onClose={onClose} label="Ajouter un compte Telegram">
      <AddForm onCreated={onCreated} />
    </Modal>
  );
}

function AddForm({ onCreated }: { onCreated: (a: TgAccount) => void }) {
  const { db, addAccount } = useStore();
  const close = useModalClose();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const username = parseUsername(value);
    if (!username) return setError('Saisissez un @username valide (5 à 32 caractères : lettres, chiffres, _) ou un lien t.me/…');
    if (db.accounts.some((a) => a.username.toLowerCase() === username.toLowerCase())) return setError(`@${username} est déjà enregistré.`);
    const acc = addAccount(username);
    toast(`@${username} ajouté — dossier ${acc.caseNo}`);
    close();
    setTimeout(() => onCreated(acc), 200);
  };

  const preview = parseUsername(value);
  return (
    <form onSubmit={submit}>
      <ModalHeader title="Ajouter un compte" subtitle="Compte Telegram public uniquement" />
      <label className="field">
        <span className="field-label">@username ou lien t.me</span>
        <span className="input-wrap">
          <LuAtSign size={20} />
          <input
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            placeholder="@username ou https://t.me/username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </span>
      </label>
      {preview && !error && (
        <div className="preview-row">
          <Avatar account={{ username: preview, displayName: null, avatarUrl: null }} size={40} />
          <div>
            <strong>@{preview}</strong>
            <small>{profileUrl(preview)}</small>
          </div>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          <LuTriangleAlert size={16} /> {error}
        </p>
      )}
      <p className="note">
        <LuShieldCheck size={16} />
        ORVYN n'enregistre que des informations publiques. Les données non collectées restent « Indisponible » : rien n'est inventé.
      </p>
      <div className="modal-actions">
        <button type="button" className="btn ghost" onClick={close}>
          Annuler
        </button>
        <button type="submit" className="btn primary" disabled={!value.trim()}>
          Ouvrir un dossier
        </button>
      </div>
    </form>
  );
}

export function ConfirmDeleteModal({ account, onClose, onConfirm }: { account: TgAccount; onClose: () => void; onConfirm: () => void }) {
  return (
    <Modal onClose={onClose} label="Supprimer un compte">
      <DeleteBody account={account} onConfirm={onConfirm} />
    </Modal>
  );
}

function DeleteBody({ account, onConfirm }: { account: TgAccount; onConfirm: () => void }) {
  const close = useModalClose();
  return (
    <div>
      <ModalHeader title="Supprimer ce compte ?" />
      <div className="preview-row">
        <Avatar account={account} size={44} />
        <div>
          <strong>@{account.username}</strong>
          <small>Dossier {account.caseNo}</small>
        </div>
      </div>
      <p className="note danger">
        <LuLock size={16} />
        Le dossier, la chronologie, les éléments de preuve et les entrées du journal associées seront supprimés de votre espace ORVYN.
      </p>
      <div className="modal-actions">
        <button className="btn ghost" onClick={close}>
          Annuler
        </button>
        <button
          className="btn danger"
          onClick={() => {
            onConfirm();
            close();
          }}
        >
          Supprimer
        </button>
      </div>
    </div>
  );
}
