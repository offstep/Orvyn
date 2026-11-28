import type { Post, ProfileChange } from '../types';

/**
 * Contrat du futur collecteur Telegram (service back-end séparé).
 * Il ne doit lire QUE des informations publiques (profil public, canaux/groupes publics).
 * Messages privés, connexions et statuts masqués ne sont pas accessibles et ne sont jamais simulés.
 */
export interface PublicProfileSnapshot {
  telegramId: string | null;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  links: string[];
  collectedAt: string;
}

export interface TelegramCollector {
  fetchPublicProfile(username: string): Promise<PublicProfileSnapshot | null>;
  fetchPublicPosts(username: string, since?: string): Promise<Post[]>;
  diffProfile(username: string, previous: PublicProfileSnapshot): Promise<ProfileChange[]>;
}

/** Collecteur du prototype : aucune collecte, aucune donnée inventée. */
export const noopCollector: TelegramCollector = {
  fetchPublicProfile: async () => null,
  fetchPublicPosts: async () => [],
  diffProfile: async () => [],
};
