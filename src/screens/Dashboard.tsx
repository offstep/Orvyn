import { useEffect, useState, type FormEvent } from 'react';
import { LuUsers, LuEye, LuFolderOpen, LuTriangleAlert, LuScrollText, LuSend, LuFileSearch, LuClock, LuActivity, LuShieldAlert, LuArrowRight, LuRefreshCw, LuDatabase } from 'react-icons/lu';
import { ActionRow, CardSkeleton, EmptyState, SectionTitle, Skeleton, Spinner, StatCard, useToast } from '../components/ui';
import { useStore } from '../store/store';
import { STATUS_LABEL, parseUsername, relativeTime } from '../lib';
import type { LogEntry } from '../types';
import { supabase } from '../lib/supabase';

const TELEGRAM_API_URL = import.meta.env.VITE_TELEGRAM_API_URL || 'https://orvyn-telegram-api-production.up.railway.app';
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
          {entry.title}
        </span>
        {entry.detail && <span className="list-sub">{entry.detail}</span>}
      </span>
      <span className="list-time">{relativeTime(entry.at)}</span>
    </button>
  );
}

export function Dashboard({ go, openDossier }: { go: (s: Screen) => void; openDossier: (id: string) => void }) {
  const { ready, db, addAccount, refresh } = useStore();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);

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

  const collectFollowedSources = async () => {
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError || !data.session?.access_token) throw new Error('Reconnectez-vous à ORVYN pour suivre les messages.');
      const response = await fetch(TELEGRAM_API_URL + '/telegram/collect-followed', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + data.session.access_token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ max_sources: 100, messages_per_source: 30 }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || 'La synchronisation des sources suivies a échoué.');
      await refresh();
      return result;
    } catch (e) {
      console.error('ORVYN message watcher:', e);
      throw e;
    }
  };

  // Poll only manually added sources while the ORVYN dashboard is open.
  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!active) return;
      try { await collectFollowedSources(); }
      catch (error) { console.error(error); }
    };
    void run();
    const timer = window.setInterval(() => { void run(); }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [refresh]);

  const observations = db.accounts.reduce((n, a) => n + a.posts.length + a.mentions.length + a.profileChanges.length, 0);
  const openCases = db.accounts.filter((a) => a.status !== 'clos').length;
  const alerts = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil');
  const recentCases = [...db.accounts].filter((a) => a.lastViewedAt).sort((a, b) => +new Date(b.lastViewedAt!) - +new Date(a.lastViewedAt!)).slice(0, 3);
  const activity = db.log.filter((l) => l.kind === 'observation' || l.kind === 'publication').slice(0, 4);
  const events = db.log.filter((l) => l.kind === 'important' || l.kind === 'profil' || l.kind === 'systeme').slice(0, 4);
  const DAY = 864e5;
  const days14 = Array.from({ length: 14 }, (_, i) => {
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setTime(start.getTime() - (13 - i) * DAY);
    return db.accounts.reduce((n, a) => n + a.posts.filter((p) => { const t = +new Date(p.at); return t >= +start && t < +start + DAY; }).length, 0);
  });
  const totalPosts14 = days14.reduce((a, b) => a + b, 0);
  const max14 = Math.max(1, ...days14);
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
        <p className="hero-hint" style={{ marginTop: 16 }}>Surveillance automatique des messages des sources que vous avez ajoutées manuellement. Synchronisation toutes les 60 secondes lorsque ORVYN est ouvert.</p>
      </section>

      <SectionTitle>Vue d'ensemble</SectionTitle>
      <div className="stat-row">
        {!ready ? (
          [0, 1, 2, 3].map((i) => (
            <div key={i} className="card stat-card">
              <Skeleton h={14} w="70%" />
              <Skeleton h={36} w={70} style={{ marginTop: 14 }} />
            </div>
          ))
        ) : (
          <>
            <StatCard icon={LuUsers} label="Comptes suivis" value={db.accounts.length} />
            <StatCard icon={LuEye} label="Observations" value={observations} hint="Publications, mentions, changements" />
            <StatCard icon={LuFolderOpen} label="Dossiers ouverts" value={openCases} />
            <StatCard icon={LuTriangleAlert} label="Signaux détectés" value={alerts.length} hint="Engagement : ≥ 1 000 vues ou ≥ 3 transferts" />
          </>
        )}
      </div>

      <div className="dash-grid">
        <div className="dash-main">
          <section className="blk o-3">
            <SectionTitle action={<button className="see-all" onClick={() => go('journal')}>Tout voir <LuArrowRight size={15} /></button>}>Dernières activités observées</SectionTitle>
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
          <section className="blk o-4">
            <SectionTitle>Signaux et événements</SectionTitle>
            <div className="card list-card">
              {!ready ? (
                <div style={{ padding: 18, display: 'grid', gap: 14 }}>
                  <Skeleton h={18} /> <Skeleton h={18} w="80%" />
                </div>
              ) : events.length ? (
                events.map((l) => <LogRow key={l.id} entry={l} onOpen={openFor(l)} />)
              ) : (
                <EmptyState icon={LuFileSearch} title="Rien à signaler" text="Les changements de profil et événements importants seront listés ici." />
              )}
            </div>
          </section>
          <section className="blk o-6">
            <SectionTitle>Publications observées · 14 jours</SectionTitle>
            <div className="card chart-card">
              {!ready ? (
                <Skeleton h={90} r={16} />
              ) : totalPosts14 === 0 ? (
                <p className="muted-text">Indisponible — aucune publication observée sur la période.</p>
              ) : (
                <>
                  <div className="bars14" role="img" aria-label="Publications observées par jour">
                    {days14.map((n, i) => (
                      <span key={i} className="bar-col" title={`${n} publication(s)`}>
                        <i className={n ? 'on' : ''} style={{ height: `${Math.max((n / max14) * 100, 4)}%` }} />
                      </span>
                    ))}
                  </div>
                  <div className="histo-axis"><span>-14 j</span><span>-7 j</span><span>Aujourd'hui</span></div>
                </>
              )}
            </div>
          </section>
        </div>

        <aside className="dash-side">
          <div className="stack blk o-1">
            {!ready ? (
              <>
                <CardSkeleton />
                <CardSkeleton />
              </>
            ) : (
              <>
                <ActionRow icon={LuScrollText} title="Journal d'activité" subtitle={`${db.log.length} entrée(s) enregistrée(s)`} status="ok" onClick={() => go('journal')} />
                <ActionRow icon={LuUsers} title="Comptes Telegram" subtitle="Ajouter, rechercher, ouvrir" onClick={() => go('accounts')} />
              </>
            )}
          </div>

          <section className="violet-card blk o-2" aria-label="Dossiers récemment consultés">
            <h2>Dossiers récemment consultés</h2>
            {!ready ? (
              <Skeleton h={64} r={20} style={{ opacity: 0.35, marginTop: 16 }} />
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

          <section className="blk o-5">
            <SectionTitle>Dossiers par statut</SectionTitle>
            <div className="card status-card">
              {(['ouvert', 'en_cours', 'en_attente', 'clos'] as const).map((st) => {
                const n = db.accounts.filter((a) => a.status === st).length;
                return (
                  <div key={st} className="status-line">
                    <span className={`status s-${st}`}>{STATUS_LABEL[st]}</span>
                    <span className="status-track"><i style={{ width: db.accounts.length ? `${(n / db.accounts.length) * 100}%` : '0%' }} /></span>
                    <b>{n}</b>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
