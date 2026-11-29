import { LuStar, LuPlug } from 'react-icons/lu';
import { useLibrary } from '../store/library';
import { useTelegram } from '../telegram/TelegramContext';
import { EmptyState } from '../components/ui';
import { GroupCard } from './Groups';
import { PageHeader } from '../shell/Shell';
import type { Group } from '../services/telegram-api';

export function FavoritesPage({ openGroup, onConnect }: { openGroup: (g: Group) => void; onConnect: () => void }) {
  const lib = useLibrary();
  const tg = useTelegram();
  const favs = lib.favorites.map((id) => tg.groups.find((g) => g.id === id)).filter((g): g is Group => !!g);
  return (
    <>
      <PageHeader eyebrow="Bibliothèque" title="Favoris" subtitle="Les groupes que vous avez marqués d’une étoile. Stockés sur cet appareil." />
      {lib.favorites.length === 0 ? (
        <EmptyState icon={LuStar} title="Aucun favori" text="Touchez l’étoile d’un groupe dans « Groupes » pour le retrouver ici." />
      ) : tg.state !== 'connected' ? (
        <EmptyState icon={LuPlug} title="Telegram non connecté" text={`${lib.favorites.length} favori(s) enregistré(s). Connectez Telegram pour afficher leurs détails.`} action={tg.state === 'disconnected' ? <button className="btn primary" onClick={onConnect}>Connecter Telegram</button> : undefined} />
      ) : (
        <div className="group-grid grid">
          {favs.map((g) => <GroupCard key={g.id} g={g} view="grid" fav onOpen={() => openGroup(g)} onFav={() => lib.toggleFavorite(g.id)} />)}
        </div>
      )}
      {tg.state === 'connected' && lib.favorites.length > favs.length && <p className="foot-note">{lib.favorites.length - favs.length} favori(s) ne sont plus accessibles depuis ce compte.</p>}
    </>
  );
}
