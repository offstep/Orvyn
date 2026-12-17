import { useState, type ReactNode } from 'react';
import { LuBell, LuChevronRight, LuMenu, LuX, LuPlug, LuCircleCheck, LuCircleAlert, LuSettings } from 'react-icons/lu';
import { Logo } from '../components/Brand';
import { Avatar, cx } from '../components/ui';
import { MOBILE_TABS, ROUTES, type RouteDef, type RouteId } from './routes';
import { useSession } from '../auth/session';
import { useTelegram } from '../telegram/TelegramContext';

const SECTIONS = ['Espace', 'Bibliothèque', 'Analyse', 'Compte'];

export function useUserDisplay() {
  const user = useSession().user;
  const meta = (user.user_metadata ?? {}) as Record<string, string | undefined>;
  const name = meta.full_name || meta.name || user.email?.split('@')[0] || 'Utilisateur';
  return { name, email: user.email ?? null, avatarUrl: meta.avatar_url || meta.picture || null };
}

function NavButton({ r, active, onGo }: { r: RouteDef; active: boolean; onGo: (id: RouteId) => void }) {
  return (
    <button className={cx('side-item', active && 'active')} onClick={() => onGo(r.id)} aria-current={active ? 'page' : undefined} title={r.label}>
      <r.Icon size={19} strokeWidth={1.7} />
      <span className="side-label">{r.label}</span>
      {r.soon && <i className="soon-dot" title="Bientôt disponible" />}
    </button>
  );
}

export function TelegramPill({ onClick }: { onClick: () => void }) {
  const { state } = useTelegram();
  const map = {
    connected: { cls: 'ok', label: 'Telegram connecté', Icon: LuCircleCheck },
    checking: { cls: 'idle', label: 'Vérification…', Icon: LuPlug },
    disconnected: { cls: 'off', label: 'Telegram non connecté', Icon: LuPlug },
    unreachable: { cls: 'warn', label: 'Serveur injoignable', Icon: LuCircleAlert },
  }[state];
  return <button className={cx('tg-pill', map.cls)} onClick={onClick}><map.Icon size={15} /> <span>{map.label}</span></button>;
}

export function Sidebar({ route, onGo, onTelegram }: { route: RouteId; onGo: (id: RouteId) => void; onTelegram: () => void }) {
  const u = useUserDisplay();
  return (
    <aside className="sidebar" aria-label="Menu principal"><div className="sidebar-orbit" aria-hidden="true" />
      <button className="side-brand" onClick={() => onGo('overview')} aria-label="Accueil ORVYN"><span className="brand-mark-shell"><Logo size={30} /></span><span className="brand-copy-shell"><strong>ORVYN</strong><small>INTELLIGENCE WORKSPACE</small></span></button>
      <nav className="side-nav">
        {SECTIONS.map((sec) => (
          <div key={sec} className="side-group">
            <p className="side-title">{sec}</p>
            {ROUTES.filter((r) => r.section === sec).map((r) => <NavButton key={r.id} r={r} active={route === r.id} onGo={onGo} />)}
          </div>
        ))}
      </nav>
      <div className="side-foot">
        <TelegramPill onClick={onTelegram} />
        <button className="side-user" onClick={() => onGo('account')}>
          <Avatar account={{ username: u.name, displayName: u.name, avatarUrl: u.avatarUrl }} size={36} />
          <span><strong>{u.name}</strong><small>{u.email ?? 'Compte ORVYN'}</small></span>
          <LuChevronRight size={16} />
        </button>
      </div>
    </aside>
  );
}

export function Topbar({ title, onMenu, onBell, unread, onTelegram, onSettings }: { title: string; onMenu: () => void; onBell: () => void; unread: number; onTelegram: () => void; onSettings: () => void }) {
  return (
    <header className="topbar"><div className="topbar-glow" aria-hidden="true" />
      <button className="icon-btn menu-btn" onClick={onMenu} aria-label="Ouvrir le menu"><LuMenu size={21} /></button>
      <div className="topbar-brand"><Logo size={24} /></div>
      <div className="topbar-heading"><span className="topbar-kicker">ESPACE DE TRAVAIL</span><h1 className="topbar-title">{title}</h1></div>
      <div className="topbar-actions">
        <TelegramPill onClick={onTelegram} />
        <button className="icon-btn settings-shortcut" onClick={onSettings} aria-label="Ouvrir les paramètres" title="Paramètres"><LuSettings size={19} /></button>
        <button className="icon-btn" onClick={onBell} aria-label="Alertes">
          <LuBell size={19} />{unread > 0 && <span className="dot-badge" />}
        </button>
      </div>
    </header>
  );
}

export function MobileNav({ route, onGo, onMore }: { route: RouteId; onGo: (id: RouteId) => void; onMore: () => void }) {
  const tabs = MOBILE_TABS.map((id) => ROUTES.find((r) => r.id === id)!);
  const moreActive = !MOBILE_TABS.includes(route);
  return (
    <nav className="mobile-nav" aria-label="Navigation principale">
      <div className="mobile-capsule">
        {tabs.map((r) => (
          <button key={r.id} className={cx('mnav-item', route === r.id && 'active')} onClick={() => onGo(r.id)} aria-current={route === r.id ? 'page' : undefined}>
            <r.Icon size={22} strokeWidth={1.7} /><span>{({ overview: 'Accueil', accounts: 'Suivis', explore: 'Explorer', activity: 'Actu', resources: 'Biblio' } as Partial<Record<RouteId, string>>)[r.id] ?? r.label}</span>
          </button>
        ))}
        <button className={cx('mnav-item', moreActive && 'active')} onClick={onMore} aria-label="Plus de menus"><LuMenu size={22} strokeWidth={1.7} /><span>Menu</span></button>
      </div>
    </nav>
  );
}

/** Feuille « Menu » mobile : les 14 entrées. */
export function MoreSheet({ route, onGo, onClose }: { route: RouteId; onGo: (id: RouteId) => void; onClose: () => void }) {
  return (
    <div className="sheet-root" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Menu">
        <div className="sheet-head"><Logo size={26} /><button className="icon-btn" onClick={onClose} aria-label="Fermer"><LuX size={20} /></button></div>
        <div className="sheet-body">
          {SECTIONS.map((sec) => (
            <div key={sec} className="side-group">
              <p className="side-title">{sec}</p>
              <div className="sheet-grid">
                {ROUTES.filter((r) => r.section === sec).map((r) => (
                  <button key={r.id} className={cx('sheet-item', route === r.id && 'active')} onClick={() => { onGo(r.id); onClose(); }}>
                    <r.Icon size={20} strokeWidth={1.7} /><span>{r.label}</span>{r.soon && <i className="soon-dot" />}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <p className="eyebrow-dark">{eyebrow}</p>}
        <h1>{title}</h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}
