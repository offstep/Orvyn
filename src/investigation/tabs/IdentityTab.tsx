import { LuExternalLink, LuImage } from 'react-icons/lu';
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
