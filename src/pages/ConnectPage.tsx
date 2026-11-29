import { LuArrowRight, LuShieldCheck } from 'react-icons/lu';
import { Logo } from '../components/Brand';
import { TelegramConnectPanel } from '../components/TelegramConnect';
import { useTelegram } from '../telegram/TelegramContext';

/** Étape 2 de l'accueil : connexion du compte Telegram (QR code en premier, téléphone en alternative). */
export function ConnectPage({ onSkip }: { onSkip: () => void }) {
  const { refresh } = useTelegram();
  return (
    <main className="login connect">
      <div className="login-aurora" aria-hidden />
      <section className="login-brand">
        <Logo size={40} />
        <p className="eyebrow-dark">Étape 2 sur 2</p>
        <h1>Connectez votre compte Telegram.</h1>
        <p className="lead">La connexion sert uniquement à résoudre les profils Telegram publics que vous choisissez. Vous gardez la main : la connexion se révoque en un clic.</p>
        <ul className="plain-list">
          <li><LuShieldCheck size={17} /> Session chiffrée sur le serveur</li>
          <li><LuShieldCheck size={17} /> Aucun message privé consulté</li>
          <li><LuShieldCheck size={17} /> Déconnexion immédiate depuis « Mon compte »</li>
        </ul>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <h2>Connecter Telegram</h2>
          <p className="login-sub">Choisissez la méthode la plus simple pour vous.</p>
          <TelegramConnectPanel onConnected={() => refresh()} />
          <button className="link-btn skip" onClick={onSkip}>Plus tard <LuArrowRight size={15} /></button>
        </div>
      </section>
    </main>
  );
}
