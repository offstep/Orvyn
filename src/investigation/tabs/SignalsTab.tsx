import { useState } from 'react';
import { LuRefreshCw, LuShieldCheck, LuUserRound, LuBot, LuTriangleAlert, LuHistory } from 'react-icons/lu';
import { Section } from '../shared';
import { formatDate, UNAVAILABLE } from '../../lib';
import type { TgAccount } from '../../types';
import { useStore } from '../../store/store';
import { fetchPublicAccount } from '../../services/telegram-public-account';

export function SignalsTab({ account: a }: { account: TgAccount }) {
  const { applyProfileSnapshot } = useStore();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = async () => {
    setBusy(true); setMessage(null); setError(null);
    try {
      const profile = await fetchPublicAccount(a.username);
      applyProfileSnapshot(a.id, profile);
      setMessage('Observation enregistrée le ' + formatDate(profile.observed_at, true) + '.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de consulter ce profil.');
    } finally { setBusy(false); }
  };
  return <>
    <Section title="Suivi du profil public">
      <p className="muted-text">Chaque actualisation crée une observation datée. ORVYN compare le nom, le pseudo, la bio, l’identifiant public de la photo et les indicateurs fournis par Telegram.</p>
      <button className="btn secondary" onClick={() => void refresh()} disabled={busy}><LuRefreshCw size={15} className={busy ? 'spin' : ''}/>{busy ? 'Vérification…' : 'Actualiser et comparer le profil'}</button>
      {message && <p className="muted-text" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </Section>
    <div className="tiles">
      <div className="tile"><span>ID Telegram</span><strong className="sm">{a.telegramId ?? UNAVAILABLE}</strong></div>
      <div className="tile"><span>Nom public</span><strong className="sm">{a.displayName ?? UNAVAILABLE}</strong></div>
      <div className="tile"><span>Observations archivées</span><strong className="sm">{a.profileSnapshots?.length ?? 0}</strong></div>
      <div className="tile"><span>Changements détectés</span><strong className="sm">{a.profileChanges?.length ?? 0}</strong></div>
    </div>
    <Section title="Indicateurs publics actuels">
      <ul className="rows">
        <li><span className="mini-icon k-publication"><LuUserRound size={16}/></span><span className="rows-main"><strong>Compte individuel</strong><small>Identité publique et identifiant Telegram.</small></span></li>
        <li><span className="mini-icon k-publication"><LuShieldCheck size={16}/></span><span className="rows-main"><strong>Vérification</strong><small>{a.profileFlags ? (a.profileFlags.verified ? 'Badge vérifié fourni par Telegram.' : 'Aucun badge vérifié fourni.') : 'Pas encore observé.'}</small></span></li>
        <li><span className="mini-icon k-publication"><LuBot size={16}/></span><span className="rows-main"><strong>Compte bot</strong><small>{a.profileFlags ? (a.profileFlags.bot ? 'Telegram indique un compte bot.' : 'Telegram ne signale pas un bot.') : 'Pas encore observé.'}</small></span></li>
        <li><span className="mini-icon k-publication"><LuTriangleAlert size={16}/></span><span className="rows-main"><strong>Signaux d’avertissement</strong><small>{a.profileFlags ? ([a.profileFlags.scam && 'Scam', a.profileFlags.fake && 'Fake'].filter(Boolean).join(' · ') || 'Aucun signalement fourni par Telegram') : 'Pas encore observé.'}</small></span></li>
        <li><span className="mini-icon k-publication"><LuHistory size={16}/></span><span className="rows-main"><strong>Historique</strong><small>Chaque observation est datée ; les versions précédentes restent conservées.</small></span></li>
      </ul>
    </Section>
    <Section title="Périmètre et limites">
      <p className="muted-text">ORVYN ne déduit pas l’identité réelle d’une personne et n’accède ni aux conversations privées, ni aux numéros, adresses IP ou statuts cachés. Les dates indiquent le moment où ORVYN a observé le profil, pas nécessairement la date exacte à laquelle un changement a été effectué.</p>
    </Section>
  </>;
}
