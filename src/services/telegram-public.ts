import type { SupabaseClient } from "@supabase/supabase-js";

export interface TelegramPublicCollection {
  ok: true;
  source: "Telegram public preview";
  collectedAt: string;
  profile: { username: string; title: string | null; description: string | null };
  posts: Array<{ id: string; url: string; excerpt: string; publishedAt: string | null }>;
  counts: { found: number; inserted: number };
  limitations: string[];
}

/** Collecte uniquement l'aperçu web public d'un canal/groupe Telegram déjà lié à un dossier. */
export async function collectTelegramPublicChannel(client: SupabaseClient, accountId: string, username: string): Promise<TelegramPublicCollection> {
  const { data, error } = await client.functions.invoke("telegram-public-preview", {
    body: { accountId, username: username.trim().replace(/^@/, "") },
  });
  if (error) throw new Error(error.message || "La collecte Telegram a échoué.");
  if (!data?.ok) throw new Error(data?.error || "Réponse invalide du collecteur Telegram.");
  return data as TelegramPublicCollection;
}
