import { useState } from 'react';
import { LuQrCode, LuSmartphone, LuRefreshCw, LuShieldCheck, LuKeyRound, LuArrowLeft, LuSend, LuLock } from 'react-icons/lu';
import { useConnectFlow } from '../hooks/useConnectFlow';
import { deliveryLabels } from '../services/telegram-api';
import { Spinner, cx } from './ui';

/** Parcours de connexion Telegram (QR, téléphone + code, 2FA). Même backend que précédemment. */
export function TelegramConnectPanel({ onConnected }: { onConnected: () => void | Promise<void> }) {
  const f = useConnectFlow(onConnected);
  const [method, setMethod] = useState<'qr' | 'phone'>('qr');

  return (
    <div className="tgc">
      {f.stage === 'choose' && (
        <>
          <div className="seg" role="tablist" aria-label="Méthode de connexion">
            <button role="tab" aria-selected={method === 'qr'} className={cx(method === 'qr' && 'active')} onClick={() => setMethod('qr')}><LuQrCode size={16} /> QR code</button>
            <button role="tab" aria-selected={method === 'phone'} className={cx(method === 'phone' && 'active')} onClick={() => setMethod('phone')}><LuSmartphone size={16} /> Téléphone</button>
          </div>

          {method === 'qr' ? (
            <div className="tgc-body">
              <ol className="tgc-steps">
                <li>Générez un QR code personnel.</li>
                <li>Telegram → <b>Paramètres</b> → <b>Appareils</b> → <b>Connecter un appareil</b>.</li>
                <li>Scannez le code et confirmez sur votre téléphone.</li>
              </ol>
              <button className="btn primary big wide" disabled={f.busy} onClick={() => void f.startQr()}>
                {f.busy ? <Spinner /> : <LuQrCode size={19} />} Générer mon QR code
              </button>
            </div>
          ) : (
            <form className="tgc-body" onSubmit={f.start}>
              <label className="field">
                <span className="field-label">Numéro de téléphone avec indicatif</span>
                <span className="input-wrap"><LuSmartphone size={19} /><input type="tel" autoComplete="tel" value={f.phone} onChange={(e) => f.setPhone(e.target.value)} placeholder="+229 …" required /></span>
              </label>
              <p className="tgc-hint"><LuLock size={14} /> Votre numéro n’est utilisé que pour recevoir le code Telegram. ORVYN ne l’affiche ni ne le conserve dans l’interface.</p>
              <button className="btn primary big wide" disabled={f.busy || f.phone.trim().length < 5}>
                {f.busy ? <Spinner /> : <LuSend size={18} />} Recevoir le code
              </button>
            </form>
          )}
        </>
      )}

      {f.stage === 'qr' && (
        <div className="tgc-body tgc-center">
          <div className={cx('qr-frame', f.qrExpired && 'expired')}>
            {f.qrImage ? <img src={f.qrImage} alt="QR code de connexion Telegram" /> : <Spinner size={28} />}
            {f.qrExpired && <div className="qr-veil">QR expiré</div>}
          </div>
          <p className="tgc-hint center">{f.qrExpired ? 'Ce QR code a expiré. Générez-en un nouveau.' : 'En attente de votre confirmation dans Telegram…'}</p>
          <div className="row-actions">
            <a className="btn primary" href={f.qrUrl}><LuSend size={16} /> Ouvrir Telegram</a>
            <button className="btn ghost" disabled={f.busy || !f.qrExpired} onClick={() => void f.refreshQr()}>{f.busy ? <Spinner /> : <LuRefreshCw size={16} />} Nouveau QR</button>
          </div>
          <button className="link-btn" onClick={f.back}><LuArrowLeft size={15} /> Autre méthode</button>
        </div>
      )}

      {f.stage === 'code' && (
        <form className="tgc-body" onSubmit={f.verify}>
          <p className="tgc-note">
            {f.delivery?.delivery_channel && deliveryLabels[f.delivery.delivery_channel]
              ? <>Telegram indique que le code a été envoyé via <strong>{deliveryLabels[f.delivery.delivery_channel]}</strong>.</>
              : <>Telegram a accepté la demande, mais son canal de livraison n’a pas pu être identifié.</>}
            {f.delivery?.delivery_timeout_seconds ? ` Un autre mode peut être proposé après ${f.delivery.delivery_timeout_seconds} secondes.` : ''}
            {f.delivery?.code_length ? ` Le code attendu contient ${f.delivery.code_length} chiffres/caractères.` : ''}
            {' '}Ne le communiquez à personne.
          </p>
          {f.delivery?.next_delivery_channel && f.delivery.next_delivery_channel !== 'unknown' && (
            <p className="tgc-hint">Si le premier mode ne fonctionne pas, Telegram peut ensuite proposer : {deliveryLabels[f.delivery.next_delivery_channel] || f.delivery.next_delivery_channel}.</p>
          )}
          <label className="field">
            <span className="field-label">Code Telegram</span>
            <span className="input-wrap"><KeyIcon /><input className="code-input" inputMode="numeric" autoComplete="one-time-code" value={f.code} onChange={(e) => f.setCode(e.target.value)} required /></span>
          </label>
          <div className="row-actions">
            <button type="button" className="btn ghost" onClick={f.back}><LuArrowLeft size={16} /> Retour</button>
            <button type="button" className="btn ghost" disabled={f.busy} onClick={() => void f.resendCode()}>{f.busy ? <Spinner /> : <LuRefreshCw size={16} />} Renvoyer</button>
            <button className="btn primary" disabled={f.busy || f.code.trim().length < 3}>{f.busy ? <Spinner /> : <LuShieldCheck size={16} />} Vérifier</button>
          </div>
        </form>
      )}

      {f.stage === 'password' && (
        <form className="tgc-body" onSubmit={f.verifyPassword}>
          <p className="tgc-note">La vérification en deux étapes est activée sur ce compte Telegram. Saisissez votre mot de passe Telegram.</p>
          <label className="field">
            <span className="field-label">Mot de passe 2FA</span>
            <span className="input-wrap"><KeyIcon /><input type="password" autoComplete="current-password" value={f.password} onChange={(e) => f.setPassword(e.target.value)} required /></span>
          </label>
          <div className="row-actions">
            <button type="button" className="btn ghost" onClick={f.back}>Annuler</button>
            <button className="btn primary" disabled={f.busy || !f.password}>{f.busy ? <Spinner /> : null} Confirmer</button>
          </div>
        </form>
      )}

      {f.error && <p className="form-error" role="alert">{f.error}</p>}
      <p className="tgc-foot"><LuShieldCheck size={15} /> La session Telegram est chiffrée sur le serveur. ORVYN ne lit pas vos messages privés.</p>
    </div>
  );
}
const KeyIcon = () => <LuKeyRound size={19} />;
