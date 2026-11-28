import { useEffect, useState, type FormEvent } from 'react';
import { LuShieldCheck, LuSmartphone, LuUsers, LuUnplug, LuRefreshCw } from 'react-icons/lu';
import { supabase } from '../lib/supabase';
import { Modal, ModalHeader, useModalClose, Spinner } from './ui';

const API_URL = import.meta.env.VITE_TELEGRAM_API_URL || 'https://orvyn-telegram-api-production.up.railway.app';

type Group = { id: string; title: string; username: string | null; kind: 'group' | 'channel' };
type DeliveryInfo = {
  delivery_channel?: string;
  delivery_type?: string;
  next_delivery_channel?: string | null;
  next_delivery_type?: string | null;
  delivery_timeout_seconds?: number | null;
  code_length?: number | null;
};

const deliveryLabels: Record<string, string> = {
  telegram_app: 'votre application Telegram (sur un appareil déjà connecté)',
  sms: 'SMS',
  phone_call: 'appel téléphonique',
  flash_call: 'appel de vérification automatique',
  missed_call: 'appel manqué de vérification',
  fragment_sms: 'SMS via Fragment',
  firebase_sms: 'SMS de vérification',
  sms_word: 'SMS contenant un mot de vérification',
  sms_phrase: 'SMS contenant une phrase de vérification',
  unknown: 'un canal que l’interface ne peut pas identifier',
};
type Stage = 'checking' | 'phone' | 'qr' | 'code' | 'password' | 'connected';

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
  const [delivery, setDelivery] = useState<DeliveryInfo | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [qrImage, setQrImage] = useState('');
  const [qrExpired, setQrExpired] = useState(false);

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

  const startQr = async () => {
    setBusy(true); setError(null); setQrExpired(false);
    try {
      const result = await api<{ status: string; qr_url: string; qr_image: string }>('/telegram/auth/qr/start', 'POST');
      setQrUrl(result.qr_url); setQrImage(result.qr_image); setStage('qr');
    } catch (e) { setError(e instanceof Error ? e.message : 'Création du QR code impossible.'); }
    finally { setBusy(false); }
  };

  const refreshQr = async () => {
    setBusy(true); setError(null); setQrExpired(false);
    try {
      const result = await api<{ status: string; qr_url?: string; qr_image?: string }>('/telegram/auth/qr/refresh', 'POST');
      if (result.status === 'connected') { await loadGroups(); return; }
      setQrUrl(result.qr_url || ''); setQrImage(result.qr_image || '');
    } catch (e) { setError(e instanceof Error ? e.message : 'Renouvellement du QR code impossible.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    if (stage !== 'qr') return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const result = await api<{ status: string }>('/telegram/auth/qr/status');
        if (!active) return;
        if (result.status === 'connected') { window.clearInterval(timer); await loadGroups(); }
        else if (result.status === 'password_required') { window.clearInterval(timer); setStage('password'); }
        else if (result.status === 'expired') { window.clearInterval(timer); setQrExpired(true); }
        else if (result.status === 'failed') { window.clearInterval(timer); setError("Telegram n'a pas pu finaliser la connexion QR. Génère un nouveau code."); setQrExpired(true); }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Vérification QR impossible.'); }
    }, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [stage]);

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const result = await api<DeliveryInfo & { status: string }>('/telegram/auth/start', 'POST', { phone: phone.trim() });
      setDelivery(result);
      setStage('code');
    } catch (e) { setError(e instanceof Error ? e.message : 'Envoi du code impossible.'); }
    finally { setBusy(false); }
  };

  const resendCode = async () => {
    setBusy(true); setError(null);
    try {
      const result = await api<DeliveryInfo & { status: string }>('/telegram/auth/resend', 'POST');
      setDelivery(result);
      setCode('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Telegram ne permet pas encore de renvoyer le code.');
    } finally {
      setBusy(false);
    }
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
          <p className="note"><LuShieldCheck size={16} /> Connectez votre compte Telegram avec un QR code officiel. Vous pouvez aussi utiliser le numéro si vous préférez.</p>
          <label className="field"><span className="field-label">Numéro de téléphone avec indicatif</span><span className="input-wrap"><input type="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+229…" required /></span></label>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={close}>Annuler</button><button type="button" className="btn ghost" disabled={busy} onClick={() => void startQr()}>{busy ? <Spinner /> : <LuShieldCheck size={17} />} Connexion par QR</button><button className="btn primary" disabled={busy || phone.trim().length < 5}>{busy ? <Spinner /> : <LuSmartphone size={17} />} Recevoir le code</button></div>
        </form>
      )}
      {stage === 'qr' && (
        <div>
          <p className="note">Ouvrez Telegram sur un appareil déjà connecté, puis scannez ce QR code. Sur ce téléphone, touchez aussi le bouton ci-dessous pour ouvrir Telegram et confirmer la connexion.</p>
          {qrImage && <div style={{display:'grid',placeItems:'center',padding:'16px'}}><img src={qrImage} alt="QR code de connexion Telegram" style={{width:220,maxWidth:'100%',height:'auto',background:'#fff',padding:10,borderRadius:12}} /></div>}
          <div className="modal-actions" style={{justifyContent:'center'}}>
            <a className="btn primary" href={qrUrl}>Ouvrir Telegram pour confirmer</a>
            <button type="button" className="btn ghost" disabled={busy || !qrExpired} onClick={() => void refreshQr()}>{busy ? <Spinner /> : <LuRefreshCw size={16} />} Nouveau QR</button>
          </div>
          <p className="note">{qrExpired ? 'Ce QR code a expiré. Demandez-en un nouveau.' : 'En attente de votre confirmation Telegram… Le QR code expire rapidement.'}</p>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={() => setStage('phone')}>Retour</button></div>
        </div>
      )}
      {stage === 'code' && (
        <form onSubmit={verify}>
          <p className="note">
            {delivery?.delivery_channel && deliveryLabels[delivery.delivery_channel]
              ? <>Telegram indique que le code a été envoyé via <strong>{deliveryLabels[delivery.delivery_channel]}</strong>.</>
              : <>Telegram a accepté la demande, mais son canal de livraison n’a pas pu être identifié.</>}
            {delivery?.delivery_timeout_seconds ? ` Un autre mode peut être proposé après ${delivery.delivery_timeout_seconds} secondes.` : ''}
            {delivery?.code_length ? ` Le code attendu contient ${delivery.code_length} chiffres/caractères.` : ''}
            {' '}Saisissez le code reçu. Ne le communiquez à personne.
          </p>
          {delivery?.next_delivery_channel && delivery.next_delivery_channel !== 'unknown' && (
            <p className="note">Si le premier mode ne fonctionne pas, Telegram peut ensuite proposer : {deliveryLabels[delivery.next_delivery_channel] || delivery.next_delivery_channel}.</p>
          )}
          <label className="field"><span className="field-label">Code Telegram</span><span className="input-wrap"><input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} required /></span></label>
          <div className="modal-actions"><button type="button" className="btn ghost" onClick={() => setStage('phone')}>Retour</button><button type="button" className="btn ghost" disabled={busy} onClick={() => void resendCode()}>{busy ? <Spinner /> : <LuRefreshCw size={16} />} Renvoyer le code</button><button className="btn primary" disabled={busy || code.trim().length < 3}>{busy ? <Spinner /> : null} Vérifier</button></div>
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
          <p className="note"><LuShieldCheck size={16} /> Compte Telegram connecté. Voici les groupes et chaînes visibles depuis votre compte. L’import des éléments dans les dossiers ORVYN sera ajouté dans une prochaine étape.</p>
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
