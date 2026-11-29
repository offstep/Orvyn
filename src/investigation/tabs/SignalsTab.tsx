import { useState } from 'react';
import { LuSend, LuAtSign, LuActivity, LuRefreshCw, LuZap } from 'react-icons/lu';
import { NoData, Section } from '../shared';
import { UNAVAILABLE, formatDate, hourHistogram, postingFrequency } from '../../lib';
import type { TgAccount } from '../../types';
import { useStore } from '../../store/store';
import { supabase } from '../../lib/supabase';
import { collectTelegramPublicChannel } from '../../services/telegram-public';

export function SignalsTab({ account: a }: { account: TgAccount }) {
  const { refresh } = useStore();
  const [collecting, setCollecting] = useState(false);
  const [collectionMessage, setCollectionMessage] = useState<string | null>(null);
  const [collectionError, setCollectionError] = useState<string | null>(null);
  const collect = async () => {
    setCollecting(true); setCollectionMessage(null); setCollectionError(null);
    try {
      const result = await collectTelegramPublicChannel(supabase, a.id, a.username);
      await refresh();
      setCollectionMessage(result.counts.found + ' publication(s) récupérée(s), ' + result.counts.inserted + ' observation(s) enregistrée(s).');
    } catch (error) {
      setCollectionError(error instanceof Error ? error.message : 'La collecte a échoué.');
    } finally { setCollecting(false); }
  };

  const posts = [...a.posts].sort((x, y) => +new Date(y.at) - +new Date(x.at));
  const [period, setPeriod] = useState<'all' | 1 | 7 | 30>('all');
  const periodStart = period === 'all' ? null : Date.now() - period * 24 * 60 * 60 * 1000;
  const visiblePosts = periodStart ? posts.filter((p) => +new Date(p.at) >= periodStart) : posts;
  const totalViews = visiblePosts.reduce((n, p) => n + (p.views || 0), 0);
  const totalForwards = visiblePosts.reduce((n, p) => n + (p.forwards || 0), 0);
  const mediaCount = visiblePosts.filter((p) => p.hasMedia).length;
  const topPost = [...visiblePosts].sort((x, y) => (y.views || 0) - (x.views || 0))[0];
  const engagementSignals = visiblePosts.filter((p) => (p.views || 0) >= 1000 || (p.forwards || 0) >= 3);
  const dayCounts = new Map<string, number>();
  visiblePosts.forEach((p) => { const day = new Date(p.at).toISOString().slice(0, 10); dayCounts.set(day, (dayCounts.get(day) || 0) + 1); });
  const peakDay = [...dayCounts.entries()].sort((x, y) => y[1] - x[1])[0];
  const freq = postingFrequency(visiblePosts);
  const hist = hourHistogram(visiblePosts);
  const max = Math.max(1, ...hist);
  const publicTimeline = [
    ...visiblePosts.map((p) => ({ id: 'post-' + p.id, at: p.at, kind: 'publication', title: 'Publication publique observée', detail: p.excerpt, meta: (p.views || 0).toLocaleString('fr-FR') + ' vues · ' + (p.forwards || 0).toLocaleString('fr-FR') + ' transferts' })),
    ...a.mentions.map((m) => ({ id: 'mention-' + m.id, at: m.at, kind: 'mention', title: 'Mention publique observée', detail: m.target, meta: m.context })),
    ...a.profileChanges.map((p) => ({ id: 'change-' + p.id, at: p.at, kind: 'profil', title: 'Évolution du profil public', detail: p.field + ' modifié(e)', meta: (p.from ?? UNAVAILABLE) + ' → ' + (p.to ?? UNAVAILABLE) }))
  ].sort((x, y) => +new Date(y.at) - +new Date(x.at)).slice(0, 30);
  const relationCounts = new Map<string, number>();
  a.mentions.forEach((m) => relationCounts.set(m.target, (relationCounts.get(m.target) || 0) + 1));
  const publicRelations = [...relationCounts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8);
  const empty = a.posts.length === 0 && a.mentions.length === 0 && a.profileChanges.length === 0;
  return (
    <>
      {empty && <NoData account={a} what="Signaux et activité" />}
      <Section title="Collecte des sources publiques">
        <p className="muted-text">ORVYN collecte les publications accessibles d’une source Telegram publique ajoutée à ce dossier. Les observations réelles sont conservées avec leurs métriques publiques lorsqu’elles sont fournies par Telegram.</p>
        <button className="btn secondary" type="button" onClick={collect} disabled={collecting}>
          <LuRefreshCw size={15} className={collecting ? 'spin' : ''} /> {collecting ? 'Collecte en cours…' : 'Actualiser les publications publiques'}
        </button>
        {collectionMessage && <p className="muted-text" role="status">{collectionMessage}</p>}
        {collectionError && <p className="auth-error" role="alert">{collectionError}</p>}
      </Section>
      <Section title="Vue intelligence publique">
        <div className="segmented" role="group" aria-label="Période d’analyse">
          {(['all', 1, 7, 30] as const).map((value) => (
            <button key={String(value)} type="button" className={period === value ? 'active' : ''} onClick={() => setPeriod(value)}>
              {value === 'all' ? 'Tout' : value === 1 ? '24 h' : value === 7 ? '7 j' : '30 j'}
            </button>
          ))}
        </div>
        <div className="tiles">
          <div className="tile"><span>Publications</span><strong>{visiblePosts.length}</strong></div>
          <div className="tile"><span>Vues cumulées</span><strong>{totalViews.toLocaleString('fr-FR')}</strong></div>
          <div className="tile"><span>Transferts</span><strong>{totalForwards.toLocaleString('fr-FR')}</strong></div>
          <div className="tile"><span>Signaux</span><strong>{engagementSignals.length}</strong></div>
          <div className="tile"><span>Pic d’activité</span><strong className="sm">{peakDay ? `${peakDay[1]} post${peakDay[1] > 1 ? 's' : ''}` : UNAVAILABLE}</strong></div>
          <div className="tile"><span>Médias</span><strong>{mediaCount}</strong></div>
          <div className="tile"><span>Fréquence</span><strong className={freq ? 'sm' : 'sm muted'}>{freq ?? UNAVAILABLE}</strong></div>
          <div className="tile"><span>Dernière publication</span><strong className={visiblePosts[0] ? 'sm' : 'sm muted'}>{visiblePosts[0] ? formatDate(visiblePosts[0].at, true) : UNAVAILABLE}</strong></div>
        </div>
        {topPost && <div className="callout"><strong>Publication la plus vue</strong><span>{topPost.excerpt}</span><small>{(topPost.views || 0).toLocaleString('fr-FR')} vues · {(topPost.forwards || 0).toLocaleString('fr-FR')} transferts · {formatDate(topPost.at, true)}</small></div>}
      </Section>
      <Section title="Signaux d’engagement">
        {engagementSignals.length === 0 ? (
          <p className="muted-text">Aucun signal au-dessus des seuils actuels (≥ 1 000 vues ou ≥ 3 transferts).</p>
        ) : (
          <ul className="rows">
            {engagementSignals.slice(0, 12).map((p) => (
              <li key={p.id}>
                <span className="mini-icon k-important"><LuZap size={16} /></span>
                <span className="rows-main">
                  <strong>{(p.views || 0).toLocaleString('fr-FR')} vues · {(p.forwards || 0).toLocaleString('fr-FR')} transferts</strong>
                  <small>{formatDate(p.at, true)} · signal public observé</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Répartition horaire des publications observées">
        {a.posts.length === 0 ? (
          <p className="muted-text">Indisponible — aucune publication observée.</p>
        ) : (
          <>
            <div className="histo" role="img" aria-label="Histogramme des publications par heure">
              {hist.map((n, h) => (
                <span key={h} className="histo-col" title={`${h} h : ${n} publication(s)`}>
                  <i style={{ height: `${(n / max) * 100}%` }} className={n ? 'on' : ''} />
                </span>
              ))}
            </div>
            <div className="histo-axis"><span>0 h</span><span>6 h</span><span>12 h</span><span>18 h</span><span>23 h</span></div>
          </>
        )}
      </Section>

      <div className="d-grid">
      <Section title="Publications publiques">
        {posts.length === 0 ? (
          <p className="muted-text">Indisponible — aucune publication collectée.</p>
        ) : (
          <ul className="rows">
            {visiblePosts.map((p) => (
              <li key={p.id}>
                <span className="mini-icon k-publication"><LuSend size={16} /></span>
                <span className="rows-main">
                  <strong>{p.excerpt}</strong>
                  <small>{formatDate(p.at, true)} · {(p.views || 0).toLocaleString('fr-FR')} vues · {(p.forwards || 0).toLocaleString('fr-FR')} transferts{p.hasMedia ? ' · média' : ''}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Mentions publiques">
        {a.mentions.length === 0 ? (
          <p className="muted-text">Indisponible — aucune mention publique collectée.</p>
        ) : (
          <ul className="rows">
            {a.mentions.map((m) => (
              <li key={m.id}>
                <span className="mini-icon k-observation"><LuAtSign size={16} /></span>
                <span className="rows-main">
                  <strong>{m.target}</strong>
                  <small>{m.context} · {formatDate(m.at, true)}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      </div>
      <Section title="Réseau public observé">
        {publicRelations.length === 0 ? (
          <p className="muted-text">Aucune relation publique observée pour le moment. ORVYN n’invente pas de relation sans observation source.</p>
        ) : (
          <div className="relation-grid">
            {publicRelations.map(([target, count]) => (
              <div className="relation-card" key={target}>
                <span className="relation-node">@{target.replace(/^@/, '')}</span>
                <span className="relation-line" aria-hidden="true" />
                <span className="relation-count">{count} observation{count > 1 ? 's' : ''}</span>
              </div>
            ))}
          </div>
        )}
        <p className="muted-text relation-note">Relations basées uniquement sur les mentions publiques réellement collectées.</p>
      </Section>

      <Section title="Timeline publique">
        {publicTimeline.length === 0 ? (
          <p className="muted-text">Aucun événement public observé.</p>
        ) : (
          <ul className="public-timeline">
            {publicTimeline.map((event) => (
              <li key={event.id}>
                <span className={`timeline-dot ${event.kind}`} aria-hidden="true" />
                <span className="timeline-main">
                  <strong>{event.title}</strong>
                  <span>{event.detail}</span>
                  <small>{formatDate(event.at, true)} · {event.meta}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Évolution des informations disponibles">
        {a.profileChanges.length === 0 ? (
          <p className="muted-text">Aucun changement de profil public observé.</p>
        ) : (
          <ul className="rows">
            {a.profileChanges.map((c) => (
              <li key={c.id}>
                <span className="mini-icon k-profil"><LuActivity size={16} /></span>
                <span className="rows-main">
                  <strong>{c.field} modifié(e)</strong>
                  <small>{formatDate(c.at, true)}</small>
                  <span className="diff"><s>{c.from ?? UNAVAILABLE}</s><b>{c.to ?? UNAVAILABLE}</b></span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
