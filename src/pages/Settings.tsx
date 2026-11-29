import { PageHeader } from '../shell/Shell';
import { usePrefsCtx } from '../store/prefsContext';
import { cx } from '../components/ui';

function Toggle({ on, onChange, label, desc }: { on: boolean; onChange: (v: boolean) => void; label: string; desc: string }) {
  return (
    <div className="setting">
      <div><strong>{label}</strong><span>{desc}</span></div>
      <button role="switch" aria-checked={on} aria-label={label} className={cx('switch', on && 'on')} onClick={() => onChange(!on)}><i /></button>
    </div>
  );
}

export function SettingsPage() {
  const [prefs, set] = usePrefsCtx();
  return (
    <>
      <PageHeader eyebrow="Compte" title="Paramètres" subtitle="Réglages d’affichage, enregistrés sur cet appareil." />
      <section className="panel">
        <div className="panel-head"><h2>Affichage</h2></div>
        <div className="pad">
          <Toggle on={prefs.reduceMotion} onChange={(v) => set({ reduceMotion: v })} label="Réduire les animations" desc="Supprime les transitions et apparitions progressives." />
          <Toggle on={prefs.compact} onChange={(v) => set({ compact: v })} label="Affichage compact" desc="Espacements réduits pour afficher plus de contenu." />
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2>À venir</h2></div>
        <div className="pad"><p className="muted-text">Notifications, langue et synchronisation des favoris entre appareils seront ajoutées avec la prochaine étape de persistance Supabase.</p></div>
      </section>
    </>
  );
}
