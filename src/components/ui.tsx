import { createContext, useContext, useEffect, useState, type ReactNode, type MouseEventHandler } from 'react';
import { createPortal } from 'react-dom';
import { LuBell, LuUserRound, LuX, LuChevronRight, LuCheck, LuHouse, LuUsers, LuFolderOpen, LuScrollText, LuSearch } from 'react-icons/lu';
import type { IconType } from 'react-icons';
import { initialOf } from '../lib';
import type { TgAccount } from '../types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ───────────── Header ───────────── */
export function Header({ onBell, onUser, unread }: { onBell: () => void; onUser: () => void; unread: number }) {
  return (
    <header className="header">
      <div className="header-inner">
        <button className="round-btn" aria-label="Alertes" onClick={onBell}>
          <LuBell size={22} />
          {unread > 0 && <span className="dot-badge" />}
        </button>
        <div className="logo" aria-label="ORVYN">
          ORVYN
        </div>
        <button className="round-btn" aria-label="Session" onClick={onUser}>
          <LuUserRound size={22} />
        </button>
      </div>
    </header>
  );
}

/* ───────────── Navigation flottante (capsule) ───────────── */
export type Screen = 'home' | 'accounts' | 'cases' | 'journal' | 'search';
const NAV: { id: Screen; label: string; Icon: IconType }[] = [
  { id: 'home', label: 'Accueil', Icon: LuHouse },
  { id: 'accounts', label: 'Comptes', Icon: LuUsers },
  { id: 'cases', label: 'Dossiers', Icon: LuFolderOpen },
  { id: 'journal', label: 'Journal', Icon: LuScrollText },
  { id: 'search', label: 'Recherche', Icon: LuSearch },
];

export function BottomNav({ screen, onChange }: { screen: Screen; onChange: (s: Screen) => void }) {
  return (
    <nav className="bottom-nav" aria-label="Navigation principale">
      <div className="bottom-nav-capsule">
        {NAV.map(({ id, label, Icon }) => (
          <button key={id} className={cx('nav-item', screen === id && 'active')} onClick={() => onChange(id)} aria-current={screen === id ? 'page' : undefined}>
            <Icon size={26} strokeWidth={1.7} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

/* ───────────── Cartes ───────────── */
export function StatCard({ icon: Icon, label, value, hint }: { icon: IconType; label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="card stat-card">
      <div className="stat-label">
        <Icon size={20} strokeWidth={1.6} />
        <span>{label}</span>
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function ActionRow({
  icon: Icon,
  title,
  subtitle,
  status,
  onClick,
}: {
  icon: IconType;
  title: string;
  subtitle: string;
  status?: 'ok' | 'warn';
  onClick?: MouseEventHandler;
}) {
  return (
    <button className="card action-row" onClick={onClick}>
      <span className="icon-square">
        <Icon size={26} strokeWidth={1.7} />
      </span>
      <span className="action-text">
        <span className="action-title">
          {title}
          {status && <i className={cx('status-dot', status)} />}
        </span>
        <span className="action-sub">{subtitle}</span>
      </span>
      <LuChevronRight size={22} className="chev" />
    </button>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      {action}
    </div>
  );
}

/* ───────────── Avatar / badges ───────────── */
export function Avatar({ account, size = 48 }: { account: Pick<TgAccount, 'displayName' | 'username' | 'avatarUrl'>; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {account.avatarUrl ? <img src={account.avatarUrl} alt="" /> : initialOf(account)}
    </span>
  );
}

export const DemoBadge = () => <span className="badge badge-demo">Démo · fictif</span>;

/* ───────────── Skeleton / empty ───────────── */
export const Skeleton = ({ h = 16, w = '100%', r = 10, style }: { h?: number; w?: number | string; r?: number; style?: React.CSSProperties }) => (
  <span className="skeleton" style={{ height: h, width: w, borderRadius: r, ...style }} />
);

export function CardSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="card skeleton-card">
      <Skeleton h={48} w={48} r={16} />
      <div style={{ flex: 1, display: 'grid', gap: 10 }}>
        <Skeleton h={16} w="55%" />
        {rows > 1 && <Skeleton h={12} w="80%" />}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: IconType; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={30} strokeWidth={1.5} />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} />;
}

/* ───────────── Modale (arrière-plan flouté) ───────────── */
export function Modal({
  onClose,
  children,
  variant = 'center',
  label,
}: {
  onClose: () => void;
  children: ReactNode;
  variant?: 'center' | 'dossier';
  label: string;
}) {
  const [closing, setClosing] = useState(false);
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);
  return createPortal(
    <div className={cx('modal-root', `modal-root-${variant}`, closing && 'closing')} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={cx('modal', `modal-${variant}`)} role="dialog" aria-modal="true" aria-label={label}>
        <ModalCtx.Provider value={close}>{children}</ModalCtx.Provider>
      </div>
    </div>,
    document.body,
  );
}
const ModalCtx = createContext<() => void>(() => {});
export const useModalClose = () => useContext(ModalCtx);

export function ModalHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const close = useModalClose();
  return (
    <div className="modal-head">
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <button className="round-btn light" aria-label="Fermer" onClick={close}>
        <LuX size={20} />
      </button>
    </div>
  );
}

/* ───────────── Toast ───────────── */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ t: string; k: number } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(id);
  }, [msg]);
  return (
    <ToastCtx.Provider value={(t) => setMsg({ t, k: Date.now() })}>
      {children}
      {msg && (
        <div className="toast" key={msg.k} role="status">
          <LuCheck size={18} /> {msg.t}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
