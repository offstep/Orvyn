import { LuQrCode, LuSmartphone, LuKeyRound, LuShieldCheck, LuLock, LuEyeOff, LuSend, LuArrowRight, LuUsers, LuFolderSearch, LuActivity } from 'react-icons/lu';
import { Logo } from '../components/Brand';
import { Spinner } from '../components/ui';

const FEATURES = [
  { Icon: LuUsers, title: 'Comptes Telegram individuels', text: 'Ouvrez des dossiers sur des comptes individuels à partir de leurs informations publiques.' },
  { Icon: LuFolderSearch, title: 'Dossiers d’analyse', text: 'Structurez ce que vous observez de public : identité, chronologie, sources.' },
  { Icon: LuActivity, title: 'Activité et tendances', text: 'Suivez les changements publics sans jamais toucher au privé.' },
];

export function LoginPage({ busy, error, onSignIn }: { busy: boolean; error: string | null; onSignIn: (intent?: 'telegram') => void }) {
  return (
    <main className="login">
      <div className="login-aurora" aria-hidden />
      <section className="login-brand">
        <Logo size={40} />
        <p className="eyebrow-dark">Intelligence publique sur les comptes Telegram</p>
        <h1>Analyser des comptes Telegram individuels, sans accéder au privé.</h1>
        <p className="lead">ORVYN rassemble vos dossiers de comptes, vos observations et vos analyses dans un espace de travail sobre — à partir d’informations accessibles légalement.</p>
        <ul className="feature-list">
          {FEATURES.map(({ Icon, title, text }) => (
            <li key={title}><span className="ficon"><Icon size={20} strokeWidth={1.7} /></span><div><strong>{title}</strong><p>{text}</p></div></li>
          ))}
        </ul>
      </section>

      <section className="login-panel" aria-labelledby="login-title">
        <div className="login-card">
          <h2 id="login-title">Bienvenue</h2>
          <p className="login-sub">Ouvrez votre espace en deux étapes simples.</p>

          <ol className="steps2">
            <li className="on"><b>1</b><div><strong>Votre espace ORVYN</strong><span>Connexion sécurisée avec Google</span></div></li>
            <li><b>2</b><div><strong>Votre compte Telegram</strong><span>QR code ou numéro de téléphone</span></div></li>
          </ol>

          <button className="btn primary big wide cta" onClick={() => onSignIn('telegram')} disabled={busy}>
            {busy ? <Spinner /> : <LuSend size={19} />} Connecter mon compte Telegram
          </button>
          <button className="btn ghost wide" onClick={() => onSignIn()} disabled={busy}>
            Continuer sans Telegram <LuArrowRight size={17} />
          </button>
          {error && <p className="form-error" role="alert">{error}</p>}

          <div className="methods" aria-label="Méthodes Telegram disponibles après connexion">
            <span><LuQrCode size={16} /> QR code</span>
            <span><LuSmartphone size={16} /> Téléphone</span>
            <span><LuKeyRound size={16} /> Double authentification</span>
          </div>

          <div className="trust">
            <p><LuLock size={15} /> <span>Session Telegram <b>chiffrée côté serveur</b> ; code et mot de passe ne sont jamais conservés dans votre navigateur.</span></p>
            <p><LuEyeOff size={15} /> <span>Messages privés, numéros, adresses IP et statuts masqués <b>ne sont jamais affichés</b>.</span></p>
            <p><LuShieldCheck size={15} /> <span>Vos données sont isolées par compte. Vous pouvez tout déconnecter ou supprimer à tout moment.</span></p>
          </div>
        </div>
      </section>
    </main>
  );
}
