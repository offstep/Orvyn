import type { Database, LogEntry, TgAccount } from '../types';
import { caseNumber } from '../lib';

/**
 * DONNÉES DE DÉMONSTRATION — 100 % FICTIVES.
 * Aucun de ces comptes ne correspond à une personne réelle ; ils servent uniquement
 * à montrer l'interface. Chaque entrée porte isDemo: true et est étiquetée dans l'UI.
 */
const ago = (days: number, hour = 12, min = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, min, 0, 0);
  return d.toISOString();
};

export function buildDemoDatabase(): Database {
  const year = new Date().getFullYear();

  const atlas: TgAccount = {
    id: 'demo_atlas',
    caseNo: caseNumber(1, year),
    username: 'demo_atlas_news',
    telegramId: '000000001',
    displayName: 'Atlas Brief (démo)',
    bio: 'Canal fictif de veille — exemple de bio publique pour la démonstration.',
    avatarUrl: null,
    addedAt: ago(21, 9, 14),
    openedAt: ago(21, 9, 20),
    lastViewedAt: ago(1, 18, 5),
    status: 'en_cours',
    isDemo: true,
    links: ['https://example.org/atlas-brief', 'https://t.me/demo_atlas_chat'],
    posts: [
      { id: 'p1', at: ago(1, 8, 42), excerpt: 'Publication fictive n°1 — résumé du matin.', url: null },
      { id: 'p2', at: ago(2, 8, 51), excerpt: 'Publication fictive n°2 — lien vers un article.', url: null },
      { id: 'p3', at: ago(3, 19, 3), excerpt: 'Publication fictive n°3 — contenu du soir.', url: null },
      { id: 'p4', at: ago(5, 8, 37), excerpt: 'Publication fictive n°4 — résumé du matin.', url: null },
      { id: 'p5', at: ago(6, 9, 10), excerpt: 'Publication fictive n°5 — annonce.', url: null },
      { id: 'p6', at: ago(8, 19, 22), excerpt: 'Publication fictive n°6 — contenu du soir.', url: null },
      { id: 'p7', at: ago(9, 8, 44), excerpt: 'Publication fictive n°7 — résumé du matin.', url: null },
      { id: 'p8', at: ago(12, 8, 29), excerpt: 'Publication fictive n°8 — résumé du matin.', url: null },
    ],
    mentions: [
      { id: 'm1', at: ago(2, 8, 51), target: '@demo_nordlicht', context: 'Mention fictive dans une publication publique.' },
      { id: 'm2', at: ago(9, 8, 44), target: '@demo_kestrel_ops', context: 'Mention fictive dans une publication publique.' },
    ],
    profileChanges: [
      { id: 'c1', at: ago(7, 14, 2), field: 'Bio', from: 'Canal fictif de veille.', to: 'Canal fictif de veille — exemple de bio publique pour la démonstration.' },
    ],
    timeline: [
      { id: 't1', at: ago(21, 9, 14), observedAt: ago(21, 9, 14), title: 'Compte enregistré dans ORVYN', detail: 'Ajout manuel du compte public.', source: 'Saisie analyste' },
      { id: 't2', at: ago(12, 8, 29), observedAt: ago(12, 8, 40), title: 'Première publication observée', detail: 'Début de la période d’observation des publications.', source: 'Publication publique (démo)' },
      { id: 't3', at: ago(7, 14, 2), observedAt: ago(7, 14, 10), title: 'Modification de la bio publique', detail: 'La description du profil a été complétée.', source: 'Profil public (démo)' },
      { id: 't4', at: ago(2, 8, 51), observedAt: ago(2, 9, 0), title: 'Mention d’un autre compte public', detail: '@demo_nordlicht mentionné dans une publication.', source: 'Publication publique (démo)' },
    ],
    evidence: [
      { id: 'e1', kind: 'lien', title: 'Page publique du canal (fictive)', url: 'https://t.me/demo_atlas_news', collectedAt: ago(21, 9, 30), reliability: 'high', note: 'Source primaire.' },
      { id: 'e2', kind: 'capture', title: 'Capture du profil — avant modification (fictive)', url: null, collectedAt: ago(8, 10, 0), reliability: 'medium', note: 'Capture manuelle, non horodatée par un tiers.' },
      { id: 'e3', kind: 'document', title: 'Note d’analyste n°1 (fictive)', url: null, collectedAt: ago(4, 16, 45), reliability: 'unverified', note: null },
    ],
    analysis: {
      summary:
        'Compte fictif publiant à rythme régulier, surtout en début de matinée et en fin de journée. Les mentions observées sont rares et uniquement publiques.',
      trends: ['Publications concentrées le matin (≈ 8 h–9 h).', 'Une modification de bio observée sur la période.', 'Deux mentions de comptes publics.'],
      activePeriods: ['Tous les jours ouvrés, 8 h–9 h', 'Soirée (≈ 19 h) en milieu de semaine'],
      quietPeriods: ['Aucune publication observée entre le jour 10 et le jour 11 avant aujourd’hui.'],
      confidence: 'medium',
      confidenceNote: 'Basée sur 8 publications observées : échantillon réduit, conclusions indicatives.',
    },
  };

  const nord: TgAccount = {
    id: 'demo_nordlicht',
    caseNo: caseNumber(2, year),
    username: 'demo_nordlicht',
    telegramId: '000000002',
    displayName: 'Nordlicht (démo)',
    bio: null,
    avatarUrl: null,
    addedAt: ago(12, 15, 30),
    openedAt: ago(12, 15, 31),
    lastViewedAt: ago(4, 11, 20),
    status: 'ouvert',
    isDemo: true,
    links: [],
    posts: [
      { id: 'p1', at: ago(3, 22, 12), excerpt: 'Publication fictive de nuit.', url: null },
      { id: 'p2', at: ago(4, 23, 1), excerpt: 'Publication fictive de nuit.', url: null },
    ],
    mentions: [],
    profileChanges: [],
    timeline: [{ id: 't1', at: ago(12, 15, 30), observedAt: ago(12, 15, 30), title: 'Compte enregistré dans ORVYN', detail: null, source: 'Saisie analyste' }],
    evidence: [],
    analysis: null,
  };

  const kestrel: TgAccount = {
    id: 'demo_kestrel',
    caseNo: caseNumber(3, year),
    username: 'demo_kestrel_ops',
    telegramId: null,
    displayName: null,
    bio: null,
    avatarUrl: null,
    addedAt: ago(3, 10, 5),
    openedAt: ago(3, 10, 6),
    lastViewedAt: null,
    status: 'en_attente',
    isDemo: true,
    links: [],
    posts: [],
    mentions: [],
    profileChanges: [],
    timeline: [{ id: 't1', at: ago(3, 10, 5), observedAt: ago(3, 10, 5), title: 'Compte enregistré dans ORVYN', detail: null, source: 'Saisie analyste' }],
    evidence: [],
    analysis: null,
  };

  const log: LogEntry[] = [
    { id: 'l1', accountId: 'demo_atlas', kind: 'publication', title: 'Nouvelle publication détectée', detail: '@demo_atlas_news — résumé du matin (fictif).', at: ago(1, 8, 45), source: 'Publication publique (démo)', isDemo: true },
    { id: 'l2', accountId: 'demo_nordlicht', kind: 'observation', title: 'Nouvelle observation', detail: 'Publication nocturne observée sur @demo_nordlicht.', at: ago(3, 22, 15), source: 'Publication publique (démo)', isDemo: true },
    { id: 'l3', accountId: 'demo_atlas', kind: 'important', title: 'Mention d’un compte suivi', detail: '@demo_atlas_news mentionne @demo_nordlicht.', at: ago(2, 9, 0), source: 'Publication publique (démo)', isDemo: true },
    { id: 'l4', accountId: 'demo_atlas', kind: 'profil', title: 'Changement de profil public', detail: 'Bio modifiée sur @demo_atlas_news.', at: ago(7, 14, 10), source: 'Profil public (démo)', isDemo: true },
    { id: 'l5', accountId: 'demo_kestrel', kind: 'systeme', title: 'Compte enregistré', detail: '@demo_kestrel_ops ajouté — aucune donnée collectée.', at: ago(3, 10, 5), source: 'Saisie analyste', isDemo: true },
  ];

  return { version: 1, counter: 3, accounts: [atlas, nord, kestrel], log };
}
