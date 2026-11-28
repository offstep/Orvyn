import { useState } from 'react';
import { LuSend, LuLock, LuShieldCheck, LuFolderLock, LuClock, LuUsers, LuTriangleAlert, LuArrowRight, LuCheck } from 'react-icons/lu';
import { Modal, ModalHeader, Spinner, useModalClose } from '../components/ui';
import { useAuth, telegramConfigured } from '../auth/auth';

const FEATURES = [
  { Icon: LuUsers, title: 'Comptes publics', text: 'Enregistrez des comptes Telegram publics par @username ou lien t.me.' },
  { Icon: LuFolderLock, title: 'Dossiers confidentiels', text: 'Un dossier d’investigation structuré pour chaque compte.' },
  { Icon: LuClock, title: 'Chronologie sourcée', text: 'Chaque événement est daté, horodaté et relié à sa source.' },
];

export function Login() {
  const { loginDemo, loginWithTelegram } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState(false);

  const telegram = async () => {
    setError(null);
    if (!telegramConfigured) return setHelp(true);
    setBusy(true);
    try {
      await loginWithTelegram();
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      if (m !== 'CANCELLED') setError(m || 'La connexion Telegram a échoué. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <header className="login-hero">
        <div className="logo logo-xl">ORVYN</div>
        <p>Intelligence et investigation Telegram, à partir de sources publiques uniquement.</p>
      </header>

      <main className="login-main">
        <section className="card login-card" aria-labelledby="login-title">
          <h1 id="login-title">Connexion</h1>
          <p className="login-sub">Accédez à vos dossiers d’investigation.</p>

          <button className="btn tg" onClick={telegram} disabled={busy}>
            {busy ? <Spinner size={20} /> : <LuSend size={21} />}
            {busy ? 'Ouverture de Telegram…' : 'Se connecter avec Telegram'}
          </button>
          {error && (
            <p className="form-error" role="alert">
              <LuTriangleAlert size={16} /> {error}
            </p>
          )}

          <div className="divider"><span>ou</span></div>

          <button className="btn ghost wide" onClick={loginDemo}>
            Explorer en mode démonstration <LuArrowRight size={18} />
          </button>

          <p className="note">
            <LuLock size={16} />
            ORVYN ne lit ni vos messages, ni vos discussions privées. La connexion Telegram ne transmet que votre identité publique (nom, @username, photo).
          </p>
        </section>

        <section className="login-features" aria-label="Fonctionnalités">
          {FEATURES.map(({ Icon, title, text }) => (
            <div key={title} className="card feature">
              <span className="icon-square sm"><Icon size={22} strokeWidth={1.7} /></span>
              <div>
                <strong>{title}</strong>
                <p>{text}</p>
              </div>
            </div>
          ))}
        </section>
        <p className="legal"><LuShieldCheck size={14} style={{ verticalAlign: -2 }} /> Sources publiques uniquement · aucune donnée privée</p>
      </main>

      {help && (
        <Modal onClose={() => setHelp(false)} label="Configurer la connexion Telegram">
          <HelpBody onDemo={loginDemo} />
        </Modal>
      )}
    </div>
  );
}

function HelpBody({ onDemo }: { onDemo: () => void }) {
  const close = useModalClose();
  return (
    <div>
      <ModalHeader title="Connexion Telegram à configurer" subtitle="Aucun bot n’est encore relié à cette version" />
      <ol className="steps">
        <li>Créez un bot avec <b>@BotFather</b> (<code>/newbot</code>) et notez son token.</li>
        <li>Associez votre domaine : <code>/setdomain</code> → l’adresse où ORVYN est hébergé.</li>
        <li>Renseignez <code>VITE_TELEGRAM_BOT_ID</code> (la partie numérique avant « : » du token) puis redéployez.</li>
        <li>Vérifiez la connexion côté serveur (Supabase Edge Function) : le token ne doit jamais être dans le front-end.</li>
      </ol>
      <p className="note"><LuCheck size={16} /> En attendant, le mode démonstration donne accès à toute l’interface avec des données fictives.</p>
      <div className="modal-actions">
        <button className="btn ghost" onClick={close}>Fermer</button>
        <button className="btn primary" onClick={onDemo}>Mode démonstration</button>
      </div>
    </div>
  );
}
