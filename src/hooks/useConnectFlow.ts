import { useEffect, useState, type FormEvent } from 'react';
import { api, type DeliveryInfo } from '../services/telegram-api';

export type ConnectStage = 'choose' | 'qr' | 'code' | 'password';

/**
 * Machine d'états de connexion Telegram. La logique réseau est reprise telle quelle de
 * l'ancien TelegramConnectModal (QR : start/status/refresh · téléphone : start/resend/code · 2FA : password).
 * `onConnected` est appelé quand le backend répond « connected ».
 */
export function useConnectFlow(onConnected: () => void | Promise<void>) {
  const [stage, setStage] = useState<ConnectStage>('choose');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<DeliveryInfo | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [qrImage, setQrImage] = useState('');
  const [qrExpired, setQrExpired] = useState(false);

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
      if (result.status === 'connected') { await onConnected(); return; }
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
        if (result.status === 'connected') { window.clearInterval(timer); await onConnected(); }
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
      else { setCode(''); await onConnected(); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Vérification impossible.'); }
    finally { setBusy(false); }
  };

  const verifyPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api('/telegram/auth/password', 'POST', { password });
      setPassword('');
      await onConnected();
    } catch (e) { setError(e instanceof Error ? e.message : 'Vérification impossible.'); }
    finally { setBusy(false); }
  };

  const back = () => { setPassword(''); setError(null); setStage('choose'); };

  return { stage, setStage, phone, setPhone, code, setCode, password, setPassword, busy, error, setError, delivery, qrUrl, qrImage, qrExpired, startQr, refreshQr, start, resendCode, verify, verifyPassword, back };
}
