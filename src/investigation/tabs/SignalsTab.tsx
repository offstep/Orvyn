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
  const freq = postingFrequency(a.posts);
  const hist = hourHistogram(a.posts);
  const max = Math.max(1, ...hist);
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
      <div className="tiles">
        <div className="tile"><span>Publications observées</span><strong>{a.posts.length}</strong></div>
        <div className="tile"><span>Vues cumulées</span><strong>{a.posts.reduce((n, p) => n + (p.views || 0), 0).toLocaleString('fr-FR')}</strong></div>
        <div className="tile"><span>Transferts</span><strong>{a.posts.reduce((n, p) => n + (p.forwards || 0), 0).toLocaleString('fr-FR')}</strong></div>
        <div className="tile"><span>Signaux</span><strong>{a.posts.filter((p) => (p.views || 0) >= 1000 || (p.forwards || 0) >= 3).length}</strong></div>
        <div className="tile"><span>Fréquence</span><strong className={freq ? 'sm' : 'sm muted'}>{freq ?? UNAVAILABLE}</strong></div>
        <div className="tile"><span>Dernière publication</span><strong className={posts[0] ? 'sm' : 'sm muted'}>{posts[0] ? formatDate(posts[0].at, true) : UNAVAILABLE}</strong></div>
      </div>
      <Section title="Signaux d’engagement">
        {a.posts.filter((p) => (p.views || 0) >= 1000 || (p.forwards || 0) >= 3).length === 0 ? (
          <p className="muted-text">Aucun signal au-dessus des seuils actuels (≥ 1 000 vues ou ≥ 3 transferts).</p>
        ) : (
          <ul className="rows">
            {a.posts.filter((p) => (p.views || 0) >= 1000 || (p.forwards || 0) >= 3).slice(0, 12).map((p) => (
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
            {posts.map((p) => (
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
