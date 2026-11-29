import type { SupabaseClient } from "@supabase/supabase-js";

export interface TelegramPublicCollection {
  ok: true;
  source: "Telegram connected account";
  collectedAt: string;
  profile: { username: string; title: string | null; description: string | null };
  posts: Array<{ id: string; url: string; excerpt: string; publishedAt: string | null; views?: number | null; forwards?: number | null; hasMedia?: boolean }>;
  counts: { found: number; inserted: number };
}

/** Collecte les publications d'une source publique enregistrée dans ORVYN via le backend Telegram connecté. */
export async function collectTelegramPublicChannel(client: SupabaseClient, accountId: string, username: string): Promise<TelegramPublicCollection> {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Reconnectez-vous à ORVYN pour lancer la collecte.");
  const api = import.meta.env.VITE_TELEGRAM_API_URL || "https://orvyn-telegram-api-production.up.railway.app";
  const response = await fetch(api + "/telegram/collect", {
    method: "POST",
    headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify({ group_id: username.trim().replace(/^@/, ""), limit: 100 }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.detail || "La collecte Telegram a échoué.");
  return {
    ok: true,
    source: "Telegram connected account",
    collectedAt: new Date().toISOString(),
    profile: { username: result.source?.username || username, title: result.source?.title || null, description: null },
    posts: [],
    counts: { found: Number(result.fetched || 0), inserted: Number(result.saved_or_updated || 0) },
  };
}
