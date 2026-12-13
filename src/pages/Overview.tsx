import { LuUserRound, LuActivity, LuFolderOpen, LuArrowRight, LuSearch, LuUsers, LuSparkles, LuShieldCheck } from 'react-icons/lu';
import { PageHeader, useUserDisplay } from '../shell/Shell';
import { useStore } from '../store/store';
import { EmptyState } from '../components/ui';
import type { RouteId } from '../shell/routes';

export function Overview({ go, openDossier }: { go: (r: RouteId) => void; openDossier: (id: string) => void }) {
  const { ready, db } = useStore();
  const { name } = useUserDisplay();
  const observations = db.accounts.reduce((n, a) => n + a.profileChanges.length + a.timeline.length, 0);
  const activeCases = db.accounts.filter(a => a.status !== 'clos').length;
  return (
    <>
      <section className="overview-hero">
        <div className="overview-hero-grid" aria-hidden="true" />
        <div className="overview-hero-content">
          <span className="overview-kicker"><LuSparkles size={14} /> ORVYN INTELLIGENCE / OVERVIEW</span>
          <h2>Votre espace.<br /><em>Votre vision.</em></h2>
          <p>Centralisez vos observations publiques, explorez les comptes et transformez les informations accessibles en dossiers vérifiables.</p>
          <div className="overview-hero-actions">
            <button className="btn primary" onClick={() => go('accounts')}>Ouvrir les dossiers <LuArrowRight size={16} /></button>
            <span className="overview-trust"><LuShieldCheck size={15} /> Sources publiques uniquement</span>
          </div>
        </div>
        <div className="overview-orb" aria-hidden="true"><div className="orb-core" /><i /><b /></div>
        <div className="overview-hero-index">01 <span>/ WORKSPACE</span></div>
      </section>
      <PageHeader eyebrow="Vue d’ensemble" title={'Bienvenue, ' + name.split(' ')[0]} subtitle="Voici l’état actuel de votre espace de veille et d’investigation." actions={<button className="btn primary" onClick={() => go('explore')}><LuSearch size={17} /> Explorer un compte</button>} />
      <div className="overview-stat-grid">
        <div className="overview-stat"><span className="overview-stat-icon"><LuUserRound size={19} /></span><span className="overview-stat-label">Comptes suivis</span><strong>{db.accounts.length.toString().padStart(2, '0')}</strong><small>Comptes enregistrés</small></div>
        <div className="overview-stat"><span className="overview-stat-icon"><LuActivity size={19} /></span><span className="overview-stat-label">Observations</span><strong>{observations.toString().padStart(2, '0')}</strong><small>Éléments dans la chronologie</small></div>
        <div className="overview-stat"><span className="overview-stat-icon"><LuFolderOpen size={19} /></span><span className="overview-stat-label">Dossiers actifs</span><strong>{activeCases.toString().padStart(2, '0')}</strong><small>Hors dossiers clôturés</small></div>
      </div>
      <div className="overview-shortcuts">
        <button className="overview-shortcut" onClick={() => go('resources')}><span className="shortcut-icon"><LuFolderOpen size={20} /></span><span><strong>Bibliothèque de données</strong><small>Importer et rechercher dans vos exports Telegram.</small></span><LuArrowRight className="shortcut-arrow" size={18} /></button>
        <button className="overview-shortcut" onClick={() => go('groups')}><span className="shortcut-icon"><LuUsers size={20} /></span><span><strong>Groupes Telegram</strong><small>Explorer les groupes accessibles au compte connecté.</small></span><LuArrowRight className="shortcut-arrow" size={18} /></button>
      </div>
      <section className="panel overview-recent">
        <div className="panel-head"><div><span className="overview-section-kicker">VOTRE ACTIVITÉ</span><h2>Dossiers récemment suivis</h2></div><button className="link-btn" onClick={() => go('accounts')}>Voir tout <LuArrowRight size={14} /></button></div>
        {!ready ? <p className="muted-text pad">Chargement des dossiers…</p> : db.accounts.length === 0 ? <EmptyState icon={LuSearch} title="Votre espace est prêt" text="Ajoutez un @username Telegram individuel pour créer votre premier dossier." action={<button className="btn primary" onClick={() => go('explore')}>Explorer un compte</button>} /> :
          <ul className="rows">{db.accounts.slice(0, 6).map(a => <li key={a.id}><span className="mini-icon k-publication"><LuUserRound size={16} /></span><span className="rows-main"><strong>@{a.username}</strong><small>{a.displayName ?? 'Profil public à vérifier'} · Dossier {a.caseNo}</small></span><button className="btn ghost small" onClick={() => openDossier(a.id)}>Ouvrir</button></li>)}</ul>}
      </section>
    </>
  );
}