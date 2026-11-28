import { useState, type FormEvent } from 'react';
import { LuUsers, LuEye, LuFolderOpen, LuTriangleAlert, LuScrollText, LuSend, LuPlus, LuFileSearch, LuClock, LuActivity, LuShieldAlert, LuArrowRight } from 'react-icons/lu';
import { ActionRow, CardSkeleton, EmptyState, SectionTitle, Skeleton, StatCard, DemoBadge, useToast } from '../components/ui';
import { useStore } from '../store/store';
import { parseUsername, relativeTime } from '../lib';
import type { LogEntry } from '../types';
import type { Screen } from '../components/ui';

const KIND_ICON = { observation: LuEye, publication: LuSend, profil: LuActivity, important: LuShieldAlert, systeme: LuClock } as const;

export function LogRow({ entry, onOpen }: { entry: LogEntry; onOpen?: () => void }) {
  const Icon = KIND_ICON[entry.kind];
  return (
    <button className="list-row" onClick={onOpen} disabled={!onOpen}>
      <span className={`mini-icon k-${entry.kind}`}>
        <Icon size={18} />
      </span>
      <span className="list-main">
        <span className="list-title">
          {entry.title} {entry.isDemo && <DemoBadge />}
        </span>
        {entry.detail && <span className="list-sub">{entry.detail}</span>}
      </span>
      <span className="list-time">{relativeTime(entry.at)}</span>
    </button>
  );
}

export function Dashboard({ go, openDossier }: { go: (s: Screen) => void; openDossier: (id: string) => void }) {
  const { ready, db, addAccount } = useStore();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const start = (e: FormEvent) => {
    e.preventDefault();
    const username = parseUsername(value);
    if (!username) return setError('@username ou lien t.me invalide.');
    if (db.accounts.some((a) => a.username.toLowerCase() === username.toLowerCase())) return setError(`@${username} est déjà enregistré.`);
    const acc = addAccount(username);
    setValue('');
    toast(`Dossier ${acc.caseNo} ouvert`);
    openDossier(acc.id);
  };

  const observations = db.accounts.reduce((n, a) => n + a.posts.length + a.mentions.length + a.profileChanges.length, 0);
  const openCases = db.accounts.filter((a) => a.status !== 'clos').length;
  const alerts = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil');
  const recentCases = [...db.accounts].filter((a) => a.lastViewedAt).sort((a, b) => +new Date(b.lastViewedAt!) - +new Date(a.lastViewedAt!)).slice(0, 3);
  const activity = db.log.filter((l) => l.kind === 'observation' || l.kind === 'publication').slice(0, 4);
  const events = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil' || l.kind === 'systeme').slice(0, 4);
  const openFor = (l: LogEntry) => (l.accountId && db.accounts.some((a) => a.id === l.accountId) ? () => openDossier(l.accountId!) : undefined);

  return (
    <>
      {/* Carte marine — accès rapide à une nouvelle investigation */}
      <section className="hero-card" aria-label="Nouvelle investigation">
        <p className="eyebrow">Nouvelle investigation</p>
        <form onSubmit={start} className="hero-form">
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            placeholder="@username ou t.me/…"
            aria-label="Compte Telegram public"
            autoCapitalize="none"
            spellCheck={false}
          />
          <button type="submit" className="btn light" disabled={!value.trim()}>
            Ouvrir <LuArrowRight size={18} />
          </button>
        </form>
        <p className={error ? 'hero-hint err' : 'hero-hint'}>{error ?? 'Comptes publics uniquement — aucune donnée privée n’est consultée.'}</p>
      </section>

      <SectionTitle>Vue d'ensemble</SectionTitle>
      <div className="stat-row">
        {!ready ? (
          [0, 1, 2].map((i) => (
            <div key={i} className="card stat-card">
              <Skeleton h={14} w="70%" />
              <Skeleton h={36} w={70} style={{ marginTop: 14 }} />
            </div>
          ))
        ) : (
          <>
            <StatCard icon={LuUsers} label="Comptes suivis" value={db.accounts.length} />
            <StatCard icon={LuEye} label="Observations collectées" value={observations} hint="Publications, mentions, changements" />
            <StatCard icon={LuFolderOpen} label="Dossiers ouverts" value={openCases} />
            <StatCard icon={LuTriangleAlert} label="Alertes" value={alerts.length} />
          </>
        )}
      </div>

      <div className="stack">
        {!ready ? (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        ) : (
          <>
            <ActionRow icon={LuScrollText} title="Journal d'activité" subtitle={`${db.log.length} entrée(s) enregistrée(s)`} status="ok" onClick={() => go('journal')} />
            <ActionRow icon={LuUsers} title="Comptes Telegram" subtitle="Ajouter, rechercher, ouvrir un dossier" onClick={() => go('accounts')} />
          </>
        )}
      </div>

      {/* Carte violette — dossiers récemment consultés */}
      <section className="violet-card" aria-label="Dossiers récemment consultés">
        <h2>Dossiers récemment consultés</h2>
        {!ready ? (
          <Skeleton h={64} r={20} style={{ opacity: 0.35 }} />
        ) : recentCases.length === 0 ? (
          <div className="violet-empty">
            <LuFolderOpen size={44} strokeWidth={1.4} />
            <strong>Aucun dossier consulté</strong>
            <span>Ouvrez un dossier pour le retrouver ici.</span>
          </div>
        ) : (
          <div className="violet-list">
            {recentCases.map((a) => (
              <button key={a.id} className="violet-item" onClick={() => openDossier(a.id)}>
                <span>
                  <strong>@{a.username}</strong>
                  <small>
                    {a.caseNo} · {relativeTime(a.lastViewedAt!)}
                  </small>
                </span>
                <LuArrowRight size={20} />
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="two-col">
        <section>
          <SectionTitle>Dernières activités observées</SectionTitle>
          <div className="card list-card">
            {!ready ? (
              <div style={{ padding: 18, display: 'grid', gap: 14 }}>
                <Skeleton h={18} /> <Skeleton h={18} w="80%" /> <Skeleton h={18} w="65%" />
              </div>
            ) : activity.length ? (
              activity.map((l) => <LogRow key={l.id} entry={l} onOpen={openFor(l)} />)
            ) : (
              <EmptyState icon={LuEye} title="Aucune activité observée" text="Les observations apparaîtront ici lorsque des données publiques auront été collectées." />
            )}
          </div>
        </section>
        <section>
          <SectionTitle>Alertes et événements</SectionTitle>
          <div className="card list-card">
            {!ready ? (
              <div style={{ padding: 18, display: 'grid', gap: 14 }}>
                <Skeleton h={18} /> <Skeleton h={18} w="80%" /> <Skeleton h={18} w="65%" />
              </div>
            ) : events.length ? (
              events.map((l) => <LogRow key={l.id} entry={l} onOpen={openFor(l)} />)
            ) : (
              <EmptyState icon={LuFileSearch} title="Rien à signaler" text="Les changements de profil et événements importants seront listés ici." />
            )}
          </div>
        </section>
      </div>
      <p className="legal">
        <LuPlus size={0} />
        Les entrées marquées « Démo · fictif » sont des exemples inventés pour la démonstration.
      </p>
    </>
  );
}
