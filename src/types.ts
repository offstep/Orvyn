export type Reliability = 'high' | 'medium' | 'low' | 'unverified';
export type CaseStatus = 'ouvert' | 'en_cours' | 'en_attente' | 'clos';
export type EvidenceKind = 'capture' | 'lien' | 'document';
export type LogKind = 'observation' | 'profil' | 'publication' | 'important' | 'systeme';

export interface Post {
  id: string;
  at: string; // ISO — date/heure de publication
  excerpt: string;
  url: string | null;
  sourceUsername?: string | null;
  sourceTitle?: string | null;
  authorAttribution?: 'target' | 'other' | 'unknown';
  authorUsername?: string | null;
}

export interface Mention {
  id: string;
  at: string;
  target: string;
  context: string;
}

export interface ProfileChange {
  id: string;
  at: string;
  field: string;
  from: string | null;
  to: string | null;
}

export interface ProfileSnapshot {
  id: string;
  observedAt: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  photoId: string | null;
  verified: boolean;
  scam: boolean;
  fake: boolean;
  bot: boolean;
  deleted: boolean;
  profileUrl: string;
}

export interface TimelineEvent {
  id: string;
  at: string; // date de l'événement
  observedAt: string; // heure d'observation
  title: string;
  detail: string | null;
  source: string;
}

export interface Evidence {
  id: string;
  kind: EvidenceKind;
  title: string;
  url: string | null;
  collectedAt: string;
  reliability: Reliability;
  note: string | null;
}

export interface HistoryPage {
  id: string;
  title: string;
  createdAt: string;
  dateLabel: string;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  source: { archive: string; conversation: string; resourceId: string; messageRange: string; date: string };
  note: string;
}

export interface Analysis {
  summary: string;
  trends: string[];
  activePeriods: string[];
  quietPeriods: string[];
  confidence: Reliability;
  confidenceNote: string;
}

/** Un compte Telegram public = un dossier d'investigation. */
export interface TgAccount {
  id: string;
  caseNo: string;
  username: string; // sans @
  telegramId: string | null; // null = indisponible
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  addedAt: string;
  openedAt: string;
  lastViewedAt: string | null;
  status: CaseStatus;
  links: string[];
  posts: Post[];
  authoredPosts: Post[];
  mentions: Mention[];
  profileChanges: ProfileChange[];
  profileSnapshots: ProfileSnapshot[];
  profileFlags: { verified: boolean; scam: boolean; fake: boolean; bot: boolean; deleted: boolean } | null;
  photoId: string | null;
  timeline: TimelineEvent[];
  evidence: Evidence[];
  analysis: Analysis | null;
  historyPages?: HistoryPage[];
}

export interface LogEntry {
  id: string;
  accountId: string | null;
  kind: LogKind;
  title: string;
  detail: string | null;
  at: string;
  source: string;
}

export interface Database {
  version: 1;
  counter: number;
  accounts: TgAccount[];
  log: LogEntry[];
}
