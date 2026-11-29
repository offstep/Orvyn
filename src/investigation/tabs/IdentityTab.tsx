import { LuExternalLink, LuImage, LuHistory, LuShieldCheck, LuAlertTriangle } from 'react-icons/lu';
import { Avatar } from '../../components/ui';
import { Field, NoData, Section } from '../shared';
import { profileUrl } from '../../lib';
import type { TgAccount } from '../../types';

export function IdentityTab({ account: a }: { account: TgAccount }) {
  const nothing = !a.displayName && !a.bio && !a.telegramId && a.links.length === 0;
  return (
    <>
      <div className="identity-head">
        {a.avatarUrl ? (
          <Avatar account={a} size={96} />
        ) : (
          <div className="photo-slot" title="Photo de profil publique indisponible">
            <LuImage size={28} strokeWidth={1.4} />
            <small>Photo indisponible</small>
          </div>
        )}
        <div>
          <h3>@{a.username}</h3>
          <a className="link" href={profileUrl(a.username)} target="_blank" rel="noreferrer">
            t.me/{a.username} <LuExternalLink size={14} />
          </a>
        </div>
      </div>
      {nothing && <NoData account={a} what="Identité publique" />}
      <div className="d-grid">
      <Section title="Profil public">
        <dl className="fields">
          <Field label="Username">@{a.username}</Field>
          <Field label="Nom public" unavailable={!a.displayName}>{a.displayName}</Field>
          <Field label="Bio" unavailable={!a.bio}>{a.bio}</Field>
          <Field label="Photo de profil publique" unavailable={!a.avatarUrl} />
        </dl>
      </Section>
      <Section title="Identifiants accessibles">
        <dl className="fields">
          <Field label="ID Telegram" unavailable={!a.telegramId}><span className="mono">{a.telegramId}</span></Field>
          <Field label="N° d'affaire"><span className="mono">{a.caseNo}</span></Field>
        </dl>
      </Section>
      </div>
      <Section title="État public observé">
        <div className="rows">
          <div className="rows-main"><strong>Vérifié</strong><small>{a.profileFlags ? (a.profileFlags.verified ? 'Oui' : 'Non') : 'Non observé'}</small></div>
          <div className="rows-main"><strong>Bot</strong><small>{a.profileFlags ? (a.profileFlags.bot ? 'Oui' : 'Non') : 'Non observé'}</small></div>
          <div className="rows-main"><strong>Signalements publics</strong><small>{a.profileFlags ? [a.profileFlags.scam && 'Scam', a.profileFlags.fake && 'Fake'].filter(Boolean).join(' · ') || 'Aucun signalement fourni par Telegram' : 'Non observé'}</small></div>
          <div className="rows-main"><strong>État du compte</strong><small>{a.profileFlags ? (a.profileFlags.deleted ? 'Compte signalé supprimé' : 'Non signalé comme supprimé') : 'Non observé'}</small></div>
        </div>
      </Section>
      <Section title="Historique des observations" aside={<span className="muted-text">{a.profileSnapshots?.length ?? 0} observation(s)</span>}>
        {!a.profileSnapshots?.length ? <p className="muted-text">Aucune observation historique. Lance une actualisation dans « Signaux et activité ».</p> : (
          <ol className="timeline">
            {[...a.profileSnapshots].sort((x,y)=>new Date(y.observedAt).getTime()-new Date(x.observedAt).getTime()).map((snapshot) => (
              <li key={snapshot.id}>
                <span className="tl-dot" />
                <div className="tl-card">
                  <time>{formatDate(snapshot.observedAt, true)}</time>
                  <strong>@{snapshot.username}{snapshot.displayName ? ' · ' + snapshot.displayName : ''}</strong>
                  <p>{snapshot.bio || 'Aucune bio publique observée.'}</p>
                  <div className="tl-meta"><span><LuHistory size={13}/> Observation Telegram</span><span>{snapshot.photoId ? 'Photo publique présente' : 'Photo indisponible'}</span></div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Section>
      <Section title="Changements détectés" aside={<span className="muted-text">{a.profileChanges?.length ?? 0}</span>}>
        {!a.profileChanges?.length ? <p className="muted-text">Aucun changement constaté entre les observations disponibles.</p> : (
          <ol className="timeline">
            {[...a.profileChanges].sort((x,y)=>new Date(y.at).getTime()-new Date(x.at).getTime()).map((change) => (
              <li key={change.id}><span className="tl-dot" /><div className="tl-card"><time>{formatDate(change.at, true)}</time><strong>{change.field}</strong><p>{change.from ?? 'Indisponible'} → {change.to ?? 'Indisponible'}</p></div></li>
            ))}
          </ol>
        )}
      </Section>
      <Section title="Liens publics associés">
        {a.links.length === 0 ? (
          <p className="muted-text">Indisponible — aucun lien public associé n'a été collecté.</p>
        ) : (
          <ul className="link-list">
            {a.links.map((l) => (
              <li key={l}>
                <a className="link" href={l} target="_blank" rel="noreferrer">
                  {l} <LuExternalLink size={14} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
