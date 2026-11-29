import { useState } from 'react';
import { LuServer, LuExternalLink, LuCircleCheck, LuCircleAlert } from 'react-icons/lu';
import { PageHeader } from '../shell/Shell';
import { Spinner } from '../components/ui';
import { API_URL } from '../services/telegram-api';

const FAQ: [string, string][] = [
  ['Comment connecter mon compte Telegram ?', 'Ouvrez « Mon compte » (ou le bouton Telegram en haut), choisissez QR code ou téléphone. Pour le QR : Telegram → Paramètres → Appareils → Connecter un appareil. Si la double authentification est active, ORVYN vous demandera votre mot de passe Telegram.'],
  ['Que lit exactement ORVYN ?', 'Uniquement la liste des groupes et chaînes visibles depuis votre propre compte, et les aperçus publics des canaux que vous ouvrez en dossier. Aucun message privé, statut masqué, numéro ou adresse IP d’autres utilisateurs.'],
  ['Pourquoi n’y a-t-il ni photo, ni description, ni nombre de membres ?', 'Le serveur ne fournit pas encore ces informations. Elles apparaîtront dans la fiche du groupe dès qu’elles seront disponibles ; ORVYN n’affiche jamais d’estimation.'],
  ['Où sont stockés mes favoris et collections ?', 'Sur cet appareil, dans votre navigateur, séparés par compte. Ils ne sont pas encore synchronisés entre appareils.'],
  ['Comment tout effacer ?', 'Dans « Mon compte » → Zone sensible : déconnecter Telegram (supprime la session chiffrée du serveur) et supprimer vos données ORVYN.'],
];

export function HelpPage() {
  const [check, setCheck] = useState<'idle' | 'busy' | 'ok' | 'ko'>('idle');
  const test = async () => {
    setCheck('busy');
    try { const r = await fetch(API_URL + '/health'); setCheck(r.ok ? 'ok' : 'ko'); } catch { setCheck('ko'); }
  };
  return (
    <>
      <PageHeader eyebrow="Compte" title="Aide et assistance" subtitle="Réponses rapides et diagnostic de la connexion au serveur." />
      <section className="panel">
        <div className="panel-head"><h2>Questions fréquentes</h2></div>
        <div className="faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>
      <div className="cards2">
        <section className="panel">
          <div className="panel-head"><h2><LuServer size={18} /> Diagnostic</h2></div>
          <div className="pad">
            <p className="muted-text">Vérifie que le serveur Telegram répond.</p>
            <div className="row-actions start">
              <button className="btn ghost" onClick={() => void test()} disabled={check === 'busy'}>{check === 'busy' ? <Spinner /> : null} Tester le serveur</button>
              {check === 'ok' && <span className="ok-text"><LuCircleCheck size={16} /> Serveur joignable</span>}
              {check === 'ko' && <span className="ko-text"><LuCircleAlert size={16} /> Serveur injoignable</span>}
            </div>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Signaler un problème</h2></div>
          <div className="pad">
            <p className="muted-text">Décrivez le problème rencontré (sans jamais inclure de code Telegram ni de mot de passe).</p>
            <div className="row-actions start"><a className="btn ghost" href="https://github.com/offstep/Orvyn/issues" target="_blank" rel="noreferrer"><LuExternalLink size={16} /> Ouvrir un ticket</a></div>
          </div>
        </section>
      </div>
    </>
  );
}
