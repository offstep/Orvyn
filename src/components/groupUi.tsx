import type { Group } from '../services/telegram-api';

export const kindLabel = (g: Group) => (g.kind === 'channel' ? 'Chaîne' : 'Groupe');
export const accessLabel = (g: Group) => (g.username ? 'Public' : 'Privé');
export const publicUrl = (g: Group) => (g.username ? `https://t.me/${g.username}` : null);

/** Avatar de groupe : la photo n'est pas fournie par l'API actuelle → initiale sur teinte stable. */
export function GroupAvatar({ group, size = 48 }: { group: Group; size?: number }) {
  let h = 0;
  for (const c of String(group.id)) h = (h * 31 + c.charCodeAt(0)) % 360;
  const letter = (group.title.trim().charAt(0) || '#').toUpperCase();
  return (
    <span className="g-avatar" aria-hidden style={{ width: size, height: size, fontSize: size * 0.42, background: `linear-gradient(135deg, hsl(${h} 38% 30%), hsl(${(h + 40) % 360} 34% 20%))` }}>
      {letter}
    </span>
  );
}
