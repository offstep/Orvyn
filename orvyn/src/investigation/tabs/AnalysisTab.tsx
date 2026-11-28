import { LuInfo } from 'react-icons/lu';
import { Reliability_, Section, NoData } from '../shared';
import { RELIABILITY_LEVEL, UNAVAILABLE } from '../../lib';
import type { TgAccount } from '../../types';

export function AnalysisTab({ account: a }: { account: TgAccount }) {
  const an = a.analysis;
  if (!an) {
    return (
      <>
        <NoData account={a} what="Analyse" />
        <Section title="Synthèse du compte"><p className="muted-text">Indisponible — l'analyse n'est produite qu'à partir de données observées et sourcées.</p></Section>
        <Section title="Tendances observées"><p className="muted-text">Indisponible.</p></Section>
        <Section title="Périodes d'activité estimées"><p className="muted-text">Indisponible.</p></Section>
        <Section title="Périodes sans activité observée"><p className="muted-text">Indisponible.</p></Section>
        <Section title="Niveau de confiance"><Reliability_ value="unverified" /><p className="muted-text">Aucune conclusion n'est formulée : {UNAVAILABLE.toLowerCase()}.</p></Section>
      </>
    );
  }
  const lvl = RELIABILITY_LEVEL[an.confidence];
  return (
    <>
      <Section title="Synthèse du compte"><p className="prose">{an.summary}</p></Section>
      <Section title="Tendances observées"><ul className="bullets">{an.trends.map((t) => <li key={t}>{t}</li>)}</ul></Section>
      <div className="two-col tight">
        <Section title="Périodes d'activité estimées"><ul className="bullets">{an.activePeriods.map((t) => <li key={t}>{t}</li>)}</ul></Section>
        <Section title="Périodes sans activité observée"><ul className="bullets">{an.quietPeriods.map((t) => <li key={t}>{t}</li>)}</ul></Section>
      </div>
      <Section title="Niveau de confiance des conclusions">
        <div className="confidence">
          <div className="meter" aria-hidden><i style={{ width: `${(lvl / 3) * 100}%` }} /></div>
          <Reliability_ value={an.confidence} />
        </div>
        <p className="muted-text">{an.confidenceNote}</p>
      </Section>
      <p className="note"><LuInfo size={16} /> L'absence d'activité observée n'est pas une preuve d'inactivité : ORVYN ne voit que les informations publiques.</p>
    </>
  );
}
