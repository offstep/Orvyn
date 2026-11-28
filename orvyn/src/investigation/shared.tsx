import type { ReactNode } from 'react';
import { LuInfo } from 'react-icons/lu';
import { RELIABILITY_LABEL, RELIABILITY_LEVEL, UNAVAILABLE } from '../lib';
import type { Reliability, TgAccount } from '../types';
import { cx } from '../components/ui';

export function Field({ label, children, unavailable }: { label: string; children?: ReactNode; unavailable?: boolean }) {
  return (
    <div className="field-row">
      <dt>{label}</dt>
      <dd className={cx(unavailable && 'muted')}>{unavailable ? UNAVAILABLE : children}</dd>
    </div>
  );
}

export function Reliability_({ value }: { value: Reliability }) {
  const lvl = RELIABILITY_LEVEL[value];
  return (
    <span className={`reliab r-${value}`} title={RELIABILITY_LABEL[value]}>
      <span className="reliab-dots" aria-hidden>
        {[1, 2, 3].map((i) => (
          <i key={i} className={i <= lvl ? 'on' : ''} />
        ))}
      </span>
      {RELIABILITY_LABEL[value]}
    </span>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="d-section">
      <div className="d-section-head">
        <h4>{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Bandeau affiché tant qu'aucune donnée publique n'a été collectée. */
export function NoData({ account, what }: { account: TgAccount; what: string }) {
  return (
    <div className="nodata">
      <LuInfo size={18} />
      <p>
        <strong>{what} : {UNAVAILABLE.toLowerCase()}.</strong>{' '}
        {account.isDemo
          ? 'Ce compte de démonstration ne contient pas cette information.'
          : 'Aucune collecte n’est connectée : ORVYN n’affiche que des données réellement observées. Vous pouvez compléter ce dossier manuellement.'}
      </p>
    </div>
  );
}

export const toIso = (local: string): string => {
  const d = new Date(local);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

export const nowLocal = (): string => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
