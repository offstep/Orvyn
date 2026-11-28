import { useEffect, useState, type FormEvent } from 'react';
import { LuShieldCheck, LuSmartphone, LuUsers, LuUnplug, LuRefreshCw } from 'react-icons/lu';
import { supabase } from '../lib/supabase';
import { Modal, ModalHeader, useModalClose, Spinner } from './ui';

const API_URL = (import.meta.env.VITE_TELEGRAM_API_URL || 'https://orvyn-telegram-api-production.up.railway.app').replace(/\\/+$/, '');

type Group = { id: string; title: string; username: string | null; kind: 'group' | 'channel' };
type Stage = 'checking' | 'phone' | 'code' | 'password' | 'connected';

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Votre session ORVYN a expiré. Reconnectez-vous.');
  let response: Response;
  try {
    response = await fetch(API_URL + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + data.session.access_token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error('Le serveur Telegram est momentanément injoignable.');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.detail || 'Une erreur est survenue.');
  return payload as T;
}

export function TelegramConnectModal({ onClose }: { onClose: () => void }) {
  return <Modal onClose={onClose} label="Ajouter mon compte Telegram"><TelegramConnectBody /></Modal>;
}

function TelegramConnectBody() {
  const close = useModalClose();
  const [stage, setStage] = useState<Stage>('checking');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [groups, setGroups] = useState<Group[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadGroups = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ groups: Group[] }>('/telegram/groups');
      setGroups(result.groups);
      setStage('connected');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger les groupes.');
      setStage('connected');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    api<{ connected: boolean }>('/telegram/status')
      .then((r) => { if (active) r.connected ? void loadGroups() : setStage('phone'); })
      .catch((e) => { if (active) { setStage('phone'); setError(e instanceof Error ? e.message : 'Serveur indisponible.'); } });
    return () => { active = false; };
  }, []);

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api('/telegram/auth/start', 'POST', { phone: phone.trim() });
      setStage('code');
    } catch (e) { setError(e instanceof Error ? e.message : 'Envoi du code impossible.'); }
    finally { setBusy(false); }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const result = await api<{ status: string }>('/telegram/auth/code', 'POST', { code: code.trim() });
      if (result.status === 'password_required') setStage('password');
      else { setCode(''); await loadGroups(); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Vérification impossible.'); }
    finally { setBusy(false); }
  };

  const verifyPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api('/telegram/auth/password', 'POST', { password });
      setPassword('');
      await loadGroups();
    } catch (e) { setError(e instanceof Error ? e.message : 'Vérification impossible.'); }
    finally { setBusy(false); }
  };

  const disconnect = async () => {
    setBusy(true); setError(null);
    try {
      await api('/telegram/disconnect', 'DELETE');
      setGroups([]); setPhone(''); setCode(''); setPassword(''); setStage('phone');
    } catch (e) { setError(e instanceof Error ? e.message : 'Déconnexion impossible.'); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <ModalHeader title="Ajouter mon compte Telegram" subtitle="Connexion personnelle via MTProto" />
      {stage === 'checking' && <div className="empty"><Spinner size={26} /><p>Vérification de votre connexion Telegram…</p></div>}
      {stage === 'phone' && (
        <form onSubmit={start}>
          <p className="note"><LuShieldCheck size={16} /> Votre numéro sert uniquement à demander un code officiel à Telegram. Le code et le mot de passe 2FA sont transmis directement au serveur sécurisé ORVYN, jamais enregistrés dans le navigateur.</p>
          <label className="field"><span className="field-label">Numéro de téléphone avec indicatif</span><span className="input-wrap"><input type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+229…" required /></span></label>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Annuler</button><button className="btn primary" disabled={busy || phone.trim().length < 5}>{busy ? <Spinner /> : <LuSmartphone size={17} />} Recevoir le code</button></div>
        </form>
      )}
      {stage === 'code' && (
        <form onSubmit={verify}>
          <p className="note">Saisissez le code envoyé par Telegram dans votre application ou par SMS. Ne le communiquez à personne.</p>
          <label className="field"><span className="field-label">Code Telegram</span><span className="input-wrap"><input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} required /></span></label>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={() => setStage('phone')}>Retour</button><button className="btn primary" disabled={busy || code.trim().length < 3}>{busy ? <Spinner /> : null} Vérifier</button></div>
        </form>
      )}
      {stage === 'password' && (
        <form onSubmit={verifyPassword}>
          <p className="note">La vérification en deux étapes Telegram est activée sur ce compte. Saisissez votre mot de passe Telegram.</p>
          <label className="field"><span className="field-label">Mot de passe 2FA</span><span className="input-wrap"><input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></span></label>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={() => { setPassword(''); setStage('phone'); }}>Annuler</button><button className="btn primary" disabled={busy || !password}>{busy ? <Spinner /> : null} Confirmer</button></div>
        </form>
      )}
      {stage === 'connected' && (
        <div>
          <p className="note"><LuShieldCheck size={16} /> Compte Telegram connecté. Voici les groupes et chaînes visibles depuis votre compte. Seuls les éléments que vous sélectionnerez seront ajoutés à ORVYN.</p>
          {busy ? <div className="empty"><Spinner /><p>Chargement des groupes…</p></div> : groups.length === 0 ? <div className="empty"><LuUsers size={28} /><h3>Aucun groupe trouvé</h3><p>Aucun groupe ou canal accessible n'a été retourné.</p></div> : (
            <div className="list-card plain">{groups.map(g => <div className="preview-row" key={g.id}><span className="icon-square"><LuUsers size={20} /></span><div style={{minWidth:0,flex:1}}><strong>{g.title}</strong><small>{g.username ? '@'+g.username : 'Groupe privé'} · {g.kind === 'channel' ? 'Chaîne' : 'Groupe'}</small></div></div>)}</div>
          )}
          <div className="modal-actions"><button className="btn ghost" disabled={busy} onClick={() => void loadGroups()}><LuRefreshCw size={16} /> Actualiser</button><button className="btn danger" disabled={busy} onClick={() => void disconnect()}><LuUnplug size={16} /> Déconnecter</button><button className="btn primary" onClick={close}>Terminer</button></div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="note"><LuShieldCheck size={16} /> La session Telegram est chiffrée sur le serveur. ORVYN n'affiche pas votre numéro ni vos codes de connexion.</p>
    </div>
  );
}
