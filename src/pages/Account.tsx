import { useEffect, useState } from 'react';
import { LuUser, LuSend, LuKeyRound, LuMonitorSmartphone, LuShieldCheck, LuEyeOff, LuSlidersHorizontal, LuLogOut, LuUnplug, LuTrash2, LuDownload, LuPlug, LuTriangleAlert, LuFolderOpen, LuUsers } from 'react-icons/lu';
import { Avatar, Modal, ModalHeader, Spinner, cx, useModalClose, useToast } from '../components/ui';
import { PageHeader, useUserDisplay } from '../shell/Shell';
import { useSession } from '../auth/session';
import { useTelegram } from '../telegram/TelegramContext';
import { api } from '../services/telegram-api';
import { useStore } from '../store/store';
import { supabase } from '../lib/supabase';
import { formatDate, relativeTime } from '../lib';
import type { RouteId } from '../shell/routes';
import type { ReactNode } from 'react';

function Card({ icon: Icon, title, children, tone }: { icon: typeof LuUser; title: string; children: ReactNode; tone?: 'danger' }) {
  return (
    <section className={cx('panel acct', tone)}>
      <div className="panel-head"><h2><Icon size={18} /> {title}</h2></div>
      <div className="pad">{children}</div>
    </section>
  );
}
const KV = ({ k, v, mono }: { k: string; v: ReactNode; mono?: boolean }) => <div><dt>{k}</dt><dd className={cx(mono && 'mono')}>{v}</dd></div>;

export function AccountPage({ go, onConnect }: { go: (r: RouteId) => void; onConnect: () => void }) {
  const session = useSession();
  const u = useUserDisplay();
  const tg = useTelegram();
  const { db, clearAll } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [groupCount, setGroupCount] = useState<number | null>(null);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState<string | null>(null);

  const refreshGroups = async () => {
    if (tg.state !== 'connected') return;
    setGroupsLoading(true);
    setGroupsError(null);
    try {
      const result = await api<{ groups: unknown[]; count: number }>('/telegram/groups');
      setGroupCount(typeof result.count === 'number' ? result.count : result.groups.length);
    } catch (e) {
      setGroupsError(e instanceof Error ? e.message : 'Impossible de synchroniser les groupes Telegram.');
      setGroupCount(null);
    } finally {
      setGroupsLoading(false);
    }
  };

  useEffect(() => {
    if (tg.state === 'connected') void refreshGroups();
    else { setGroupCount(null); setGroupsError(null); }
    // La synchronisation est relancée lorsque l'état de connexion Telegram change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tg.state]);
  const [confirm, setConfirm] = useState<null | 'tg' | 'all' | 'wipe'>(null);
  const user = session.user;
  const provider = (user.app_metadata?.provider as string | undefined) ?? 'inconnu';

  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); } catch (e) { toast(e instanceof Error ? e.message : 'Action impossible.'); } finally { setBusy(null); }
  };

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), dossiers: db.accounts, journal: db.log }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'orvyn-export.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <PageHeader eyebrow="Compte" title="Mon compte" subtitle="Votre profil, votre connexion Telegram et vos données — sans jamais afficher de secret." />
      <div className="acct-grid">
        <Card icon={LuUser} title="Profil">
          <div className="profile">
            <Avatar account={{ username: u.name, displayName: u.name, avatarUrl: u.avatarUrl }} size={64} />
            <div><strong>{u.name}</strong><span>{u.email ?? 'E-mail indisponible'}</span></div>
          </div>
          <dl className="kv"><KV k="Membre depuis" v={user.created_at ? formatDate(user.created_at) : 'Indisponible'} /><KV k="Dossiers" v={db.accounts.length} /></dl>
        </Card>

        <Card icon={LuSend} title="Compte Telegram connecté">
          <div className={cx('state-line', tg.state)}>
            <i /> {tg.state === 'connected' ? 'Connecté' : tg.state === 'checking' ? 'Vérification…' : tg.state === 'unreachable' ? 'Serveur injoignable' : 'Non connecté'}
          </div>
          {tg.state === 'connected' ? (
            <>
            <dl className="kv">
              <KV k="Compte Telegram" v={tg.me?.username ? "@"+tg.me.username : "Connecté"} />
              <KV k="Dernière synchronisation" v={tg.lastSyncAt ? relativeTime(tg.lastSyncAt) : 'Indisponible'} />
              <KV k="Numéro de téléphone" v={<span className="muted">Jamais affiché</span>} />
              <KV k="Identifiant de session" v={<span className="muted">Masqué</span>} />
              <KV k="Groupes Telegram accessibles" v={groupsLoading ? 'Synchronisation…' : groupCount === null ? 'Non synchronisés' : groupCount.toLocaleString('fr-FR')} />
            </dl>
            {groupsError && <p className="form-error" role="alert">{groupsError}</p>}
            <div className="row-actions start">
              <button className="btn ghost" disabled={groupsLoading} onClick={() => void refreshGroups()}>{groupsLoading ? <Spinner /> : <LuUsers size={16} />} Actualiser les groupes</button>
              <button className="btn ghost" onClick={() => go('groups')}>Ouvrir les groupes et l’historique</button>
            </div>
            </>
          ) : <p className="muted-text">{tg.state === 'unreachable' ? (tg.error ?? 'Impossible de joindre le serveur.') : 'Aucun compte Telegram n’est relié à votre espace ORVYN.'}</p>}
          <div className="row-actions start">
            {tg.state === 'connected' && <button className="btn ghost" onClick={() => void tg.refresh()}>Actualiser la connexion</button>}
            {tg.state === 'disconnected' && <button className="btn primary" onClick={onConnect}><LuPlug size={16} /> Connecter Telegram</button>}
            {tg.state === 'unreachable' && <button className="btn ghost" onClick={() => void tg.refresh()}>Réessayer</button>}
          </div>
        </Card>

        <Card icon={LuKeyRound} title="Informations de connexion">
          <dl className="kv">
            <KV k="Méthode" v={provider === 'google' ? 'Google' : provider} />
            <KV k="Dernière connexion" v={user.last_sign_in_at ? formatDate(user.last_sign_in_at, true) : 'Indisponible'} />
            <KV k="Session valide jusqu’à" v={session.expires_at ? formatDate(new Date(session.expires_at * 1000).toISOString(), true) : 'Indisponible'} />
          </dl>
        </Card>

        <Card icon={LuMonitorSmartphone} title="Gestion des sessions">
          <p className="muted-text">Cet appareil est connecté à votre espace ORVYN. Les autres appareils Telegram liés à votre compte se gèrent dans Telegram → Paramètres → Appareils.</p>
          <div className="row-actions start">
            <button className="btn ghost" disabled={busy === 'out'} onClick={() => void run('out', async () => { const { error } = await supabase.auth.signOut(); if (error) throw error; }, 'Déconnecté')}>{busy === 'out' ? <Spinner /> : <LuLogOut size={16} />} Se déconnecter ici</button>
            <button className="btn ghost" onClick={() => setConfirm('all')}><LuMonitorSmartphone size={16} /> Tous les appareils</button>
          </div>
        </Card>

        <Card icon={LuShieldCheck} title="Sécurité">
          <ul className="check-list">
            <li>Session Telegram <b>chiffrée côté serveur</b> ; elle n’est jamais stockée dans ce navigateur.</li>
            <li>Codes de connexion et mot de passe 2FA <b>jamais conservés</b>.</li>
            <li>Chaque requête est authentifiée par votre session ORVYN.</li>
            <li>Conseil : activez la vérification en deux étapes dans Telegram.</li>
          </ul>
        </Card>

        <Card icon={LuEyeOff} title="Confidentialité">
          <ul className="check-list">
            <li>ORVYN ne lit <b>aucun message privé</b> ni statut masqué.</li>
            <li>Numéros de téléphone et adresses IP d’autres utilisateurs : <b>jamais exposés</b>.</li>
            <li>Vos dossiers sont réservés à votre compte.</li>
          </ul>
          <div className="row-actions start"><button className="btn ghost" onClick={exportData}><LuDownload size={16} /> Exporter mes données (JSON)</button></div>
        </Card>

        <Card icon={LuFolderOpen} title="Ressources">
          <p className="muted-text">Retrouve tes exports Telegram importés, explore les messages indexés et lance des recherches dans ta bibliothèque privée.</p>
          <div className="row-actions start"><button className="btn ghost" onClick={() => go('resources')}>Ouvrir les ressources</button></div>
        </Card>

        <Card icon={LuSlidersHorizontal} title="Préférences">
          <p className="muted-text">Animations, densité d’affichage et autres réglages locaux.</p>
          <div className="row-actions start"><button className="btn ghost" onClick={() => go('settings')}>Ouvrir les paramètres</button></div>
        </Card>

        <Card icon={LuTriangleAlert} title="Zone sensible" tone="danger">
          <div className="danger-row"><div><strong>Déconnecter Telegram</strong><span>Supprime la session Telegram chiffrée du serveur.</span></div><button className="btn danger-ghost" disabled={tg.state !== 'connected'} onClick={() => setConfirm('tg')}><LuUnplug size={16} /> Déconnecter</button></div>
          <div className="danger-row"><div><strong>Supprimer mes données ORVYN</strong><span>Dossiers et journal d’observations. Irréversible.</span></div><button className="btn danger-ghost" onClick={() => setConfirm('wipe')}><LuTrash2 size={16} /> Supprimer</button></div>
        </Card>
      </div>

      {confirm === 'tg' && <ConfirmModal title="Déconnecter Telegram ?" text="La session Telegram sera supprimée du serveur. La résolution de profils publics nécessitera une nouvelle connexion." action="Déconnecter" onClose={() => setConfirm(null)} onConfirm={() => tg.disconnect()} ok="Telegram déconnecté" />}
      {confirm === 'all' && <ConfirmModal title="Se déconnecter partout ?" text="Toutes vos sessions ORVYN seront fermées, sur tous vos appareils." action="Tout déconnecter" onClose={() => setConfirm(null)} onConfirm={async () => { const { error } = await supabase.auth.signOut({ scope: 'global' }); if (error) throw error; }} ok="Déconnecté de tous les appareils" />}
      {confirm === 'wipe' && (
        <ConfirmModal title="Supprimer mes données ORVYN ?" text="Tous vos dossiers et entrées de journal seront effacés, et votre session Telegram supprimée. Votre identifiant de connexion Google n’est pas supprimé par cette action : sa suppression complète nécessite une procédure serveur non disponible pour l’instant." action="Tout supprimer" requireWord="SUPPRIMER" onClose={() => setConfirm(null)} ok="Données supprimées"
          onConfirm={async () => { if (tg.state === 'connected') await tg.disconnect(); clearAll(); }} />
      )}
    </>
  );
}

function ConfirmModal({ title, text, action, onConfirm, onClose, ok, requireWord }: { title: string; text: string; action: string; onConfirm: () => Promise<void>; onClose: () => void; ok: string; requireWord?: string }) {
  return <Modal onClose={onClose} label={title}><ConfirmBody title={title} text={text} action={action} onConfirm={onConfirm} ok={ok} requireWord={requireWord} /></Modal>;
}
function ConfirmBody({ title, text, action, onConfirm, ok, requireWord }: { title: string; text: string; action: string; onConfirm: () => Promise<void>; ok: string; requireWord?: string }) {
  const close = useModalClose();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await onConfirm(); toast(ok); close(); } catch (e) { setErr(e instanceof Error ? e.message : 'Action impossible.'); setBusy(false); }
  };
  return (
    <div>
      <ModalHeader title={title} />
      <p className="note danger"><LuTriangleAlert size={16} /> {text}</p>
      {requireWord && <label className="field" style={{ marginTop: 14 }}><span className="field-label">Tapez {requireWord} pour confirmer</span><span className="input-wrap"><input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" /></span></label>}
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className="modal-actions"><button className="btn ghost" onClick={close}>Annuler</button><button className="btn danger" disabled={busy || (!!requireWord && typed.trim() !== requireWord)} onClick={() => void go()}>{busy ? <Spinner /> : null} {action}</button></div>
    </div>
  );
}
