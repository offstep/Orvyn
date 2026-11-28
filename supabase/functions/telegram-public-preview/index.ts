import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function textFromHtml(value: string): string {
  return decodeHtml(value.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " "))
    .replace(/[\t\r ]+/g, " ").replace(/\n\s+/g, "\n").trim();
}

function matchAttr(html: string, pattern: RegExp): string | null {
  const found = html.match(pattern);
  return found?.[1] ? decodeHtml(found[1]) : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Connexion requise" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !publishableKey) return json({ error: "Configuration serveur incomplète" }, 500);

  const supabase = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: "Session invalide" }, 401);
  const userId = userData.user.id;

  let body: { accountId?: string; username?: string };
  try { body = await req.json(); } catch { return json({ error: "Corps JSON invalide" }, 400); }

  const username = (body.username ?? "").trim().replace(/^@/, "");
  const accountId = body.accountId ?? "";
  if (!/^[A-Za-z0-9_]{5,32}$/.test(username)) {
    return json({ error: "Pseudo Telegram invalide. Utilisez 5 à 32 caractères : lettres, chiffres ou underscore." }, 400);
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId)) {
    return json({ error: "Identifiant de dossier invalide" }, 400);
  }

  const { data: account, error: accountError } = await supabase
    .from("tracked_accounts").select("id, handle").eq("id", accountId).eq("user_id", userId).maybeSingle();
  if (accountError) return json({ error: "Impossible de vérifier le dossier" }, 500);
  if (!account || account.handle.toLowerCase() !== username.toLowerCase()) {
    return json({ error: "Dossier introuvable ou pseudo différent" }, 404);
  }

  let response: Response;
  try {
    response = await fetch(`https://t.me/s/${encodeURIComponent(username)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ORVYN-PublicResearch/1.0)" },
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    return json({ error: "Telegram public preview est temporairement inaccessible" }, 502);
  }
  if (!response.ok) return json({ error: response.status === 404 ? "Aucun aperçu public disponible pour ce canal ou groupe" : `Telegram a répondu HTTP ${response.status}` }, response.status === 404 ? 404 : 502);

  const html = await response.text();
  const title = matchAttr(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i)
    ?? matchAttr(html, /<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:title["']/i);
  const description = matchAttr(html, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i)
    ?? matchAttr(html, /<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:description["']/i);

  const blocks = html.split(/<div class="tgme_widget_message_wrap\b/).slice(1);
  const posts = blocks.slice(-20).map((block) => {
    const postId = matchAttr(block, /data-post=["']([^"']+)["']/i);
    const messageMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const date = matchAttr(block, /<time[^>]+datetime=["']([^"']+)["']/i);
    const excerpt = messageMatch ? textFromHtml(messageMatch[1]).slice(0, 4000) : "";
    if (!postId || !postId.includes("/")) return null;
    const url = `https://t.me/${postId}`;
    return { id: postId.split("/").pop() ?? postId, url, excerpt, publishedAt: date };
  }).filter((post): post is { id: string; url: string; excerpt: string; publishedAt: string | null } => !!post);

  if (!title && !description && posts.length === 0) {
    return json({ error: "Aucune donnée exploitable : le profil n'expose peut-être pas d'aperçu public." }, 404);
  }

  const collectedAt = new Date().toISOString();
  const observations = posts.map((post) => ({
    account_id: accountId,
    user_id: userId,
    source_name: "Telegram public preview",
    source_url: post.url,
    source_record_id: post.id,
    event_type: "public_post",
    content_text: post.excerpt || null,
    published_at: post.publishedAt,
    observed_at: collectedAt,
    metadata: { method: "public_web_preview", channel: username },
  }));

  let inserted = 0;
  if (observations.length) {
    const ids = observations.map((item) => item.source_record_id);
    const { data: existing, error: existingError } = await supabase
      .from("observations").select("source_record_id").eq("account_id", accountId).eq("user_id", userId).in("source_record_id", ids);
    if (existingError) return json({ error: "Impossible de vérifier les observations existantes" }, 500);
    const known = new Set((existing ?? []).map((item: { source_record_id: string | null }) => item.source_record_id));
    const fresh = observations.filter((item) => !known.has(item.source_record_id));
    if (fresh.length) {
      const { error: insertError } = await supabase.from("observations").insert(fresh);
      if (insertError) return json({ error: "Les données ont été lues, mais leur enregistrement a échoué" }, 500);
      inserted = fresh.length;
    }
  }

  await supabase.from("activity_logs").insert({
    id: crypto.randomUUID(),
    user_id: userId,
    account_id: accountId,
    kind: "observation",
    title: "Collecte publique Telegram",
    detail: `${posts.length} publication(s) visible(s), ${inserted} nouvelle(s) observation(s) enregistrée(s).`,
    source: "Collecteur ORVYN",
    is_demo: false,
    at: collectedAt,
  });

  return json({
    ok: true,
    source: "Telegram public preview",
    collectedAt,
    profile: { username, title, description },
    posts,
    counts: { found: posts.length, inserted },
    limitations: ["Canaux et groupes publics uniquement", "Aucun message privé ni statut caché", "Aperçu public limité aux publications servies par t.me/s"],
  });
});
