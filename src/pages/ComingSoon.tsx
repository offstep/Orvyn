import { LuCheck, LuHourglass } from 'react-icons/lu';
import type { IconType } from 'react-icons';
import { PageHeader } from '../shell/Shell';

export function ComingSoon({ eyebrow, title, subtitle, Icon, items, note }: { eyebrow: string; title: string; subtitle: string; Icon: IconType; items: string[]; note?: string }) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} subtitle={subtitle} />
      <section className="soon">
        <div className="soon-ico"><Icon size={34} strokeWidth={1.4} /></div>
        <span className="soon-badge"><LuHourglass size={14} /> Bientôt disponible</span>
        <h2>Cette section est en préparation.</h2>
        <p>Aucune donnée n’est simulée : elle s’affichera ici dès que la fonctionnalité sera réellement opérationnelle.</p>
        <ul className="soon-list">{items.map((i) => <li key={i}><LuCheck size={15} /> {i}</li>)}</ul>
        {note && <p className="soon-note">{note}</p>}
      </section>
    </>
  );
}
