export type SearchEngine = 'google' | 'bing' | 'duckduckgo' | 'brave' | 'yandex';

export const SEARCH_ENGINES: Array<{ id: SearchEngine; label: string; build: (q: string) => string }> = [
  { id: 'google', label: 'Google', build: q => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  { id: 'bing', label: 'Bing', build: q => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  { id: 'duckduckgo', label: 'DuckDuckGo', build: q => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  { id: 'brave', label: 'Brave Search', build: q => `https://search.brave.com/search?q=${encodeURIComponent(q)}` },
  { id: 'yandex', label: 'Yandex', build: q => `https://yandex.com/search/?text=${encodeURIComponent(q)}` },
];

export function telegramQueries(raw: string) {
  const q = raw.trim().replace(/^@/, '');
  if (!q) return [];
  return [`site:t.me "${q}"`, `site:t.me/${q}`, `"${q}" Telegram`];
}
