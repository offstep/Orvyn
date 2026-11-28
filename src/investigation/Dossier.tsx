import { useEffect, useState } from 'react';
import { LuX, LuLock, LuExternalLink, LuBookOpen } from 'react-icons/lu';
import { Avatar, DemoBadge, Modal, Skeleton, cx, useModalClose } from '../components/ui';
import { useStore } from '../store/store';
import { STATUS_LABEL, UNAVAILABLE, formatDate, profileUrl } from '../lib';
import { IdentityTab } from './tabs/IdentityTab';
import { SignalsTab } from './tabs/SignalsTab';
import { TimelineTab } from './tabs/TimelineTab';
import { EvidenceTab } from './tabs/EvidenceTab';
import { AnalysisTab } from './tabs/AnalysisTab';

const TABS = [
  { id: 'identity', n: '01', label: 'Identité numérique' },
  { id: 'signals', n: '02', label: 'Signaux et activité' },
  { id: 'timeline', n: '03', label: 'Chronologie' },
  { id: 'evidence', n: '04', label: 'Éléments de preuve' },
  { id: 'analysis', n: '05', label: 'Analyse' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function Dossier({ accountId, onClose }: { accountId: string; onClose: () => void }) {
  return (
    <Modal onClose={onClose} variant="dossier" label="Dossier d'investigation">
      <DossierBody accountId={accountId} />
    </Modal>
  );
}

function DossierBody({ accountId }: { accountId: string }) {
  const { db, markViewed } = useStore();
  const close = useModalClose();
  const account = db.accounts.find((a) => a.id === accountId);
  const [opened, setOpened] = useState(false);
  const [tab, setTab] = useState<TabId>('identity');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    markViewed(accountId);
    const t = setTimeout(() => setLoading(false), 650);
    return () => clearTimeout(t);
  }, [accountId]);

  const switchTab = (id: TabId) => {
    if (id === tab) return;
    setLoading(true);
    setTab(id);
    setTimeout(() => setLoading(false), 260);
  };

  if (!account) {
    return (
      <div className="dossier dossier-missing" role="alert">
        <div className="dossier-missing-content">
          <strong>Dossier introuvable</strong>
          <p>Le compte sélectionné n’est plus présent dans les données chargées. Fermez cette fenêtre puis actualisez la liste des comptes.</p>
          <button className="btn primary" onClick={close}>Fermer</button>
        </div>
      </div>
    );
  }

  return (
    <div className={cx('dossier', opened && 'is-open')}>
      {/* ───── Intérieur du dossier ───── */}
      <div className="dossier-inner" aria-hidden={!opened}>
        <div className="dossier-bar">
          <div className="dossier-bar-id">
            <Avatar account={account} size={40} />
            <div>
              <strong>@{account.username}</strong>
              <small>
                {account.caseNo} · {STATUS_LABEL[account.status]}
              </small>
              {account.isDemo && <DemoBadge />}
            </div>
          </div>
          <div className="dossier-bar-actions">
            <button className="btn ghost small" onClick={() => setOpened(false)}>
              <LuBookOpen size={16} /> <span className="hide-sm">Couverture</span>
            </button>
            <button className="round-btn light" onClick={close} aria-label="Fermer le dossier">
              <LuX size={20} />
            </button>
          </div>
        </div>

        <div className="tabs" role="tablist" aria-label="Sections du dossier">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={cx('tab', tab === t.id && 'active')} onClick={() => switchTab(t.id)} tabIndex={opened ? 0 : -1}>
              <b>{t.n}</b> {t.label}
            </button>
          ))}
        </div>

        <div className="tab-panel" role="tabpanel" key={tab}>
          {loading ? (
            <div className="tab-skeleton">
              <Skeleton h={22} w="40%" />
              <Skeleton h={90} r={20} />
              <Skeleton h={90} r={20} />
              <Skeleton h={60} r={20} />
            </div>
          ) : (
            <div className="fade-in">
              {tab === 'identity' && <IdentityTab account={account} />}
              {tab === 'signals' && <SignalsTab account={account} />}
              {tab === 'timeline' && <TimelineTab account={account} />}
              {tab === 'evidence' && <EvidenceTab account={account} />}
              {tab === 'analysis' && <AnalysisTab account={account} />}
            </div>
          )}
        </div>
      </div>

      {/* ───── Couverture ───── */}
      <div className={cx('cover', opened && 'open')} aria-hidden={opened}>
        <div className="cover-tab">{account.caseNo}</div>
        <div className="cover-paper">
          <button className="round-btn light cover-close" onClick={close} aria-label="Fermer le dossier">
            <LuX size={20} />
          </button>
          <p className="cover-kicker">ORVYN · Telegram public intelligence</p>
          <h2 className="cover-title">Dossier d'investigation</h2>

          <div className="stamp" aria-label="Confidentiel">
            <LuLock size={16} /> Confidentiel
          </div>

          <dl className="cover-fields">
            <CoverField label="N° d'affaire" value={account.caseNo} mono />
            <CoverField label="Compte" value={`@${account.username}`} />
            <CoverField label="Identifiant Telegram" value={account.telegramId ?? UNAVAILABLE} muted={!account.telegramId} mono={!!account.telegramId} />
            <CoverField
              label="Profil public"
              value={
                <a href={profileUrl(account.username)} target="_blank" rel="noreferrer">
                  t.me/{account.username} <LuExternalLink size={13} />
                </a>
              }
            />
            <CoverField label="Date d'ouverture" value={formatDate(account.openedAt, true)} />
            <CoverField label="Statut" value={<span className={`status s-${account.status}`}>{STATUS_LABEL[account.status]}</span>} />
          </dl>

          {account.isDemo && <p className="cover-demo">Dossier de démonstration — données entièrement fictives.</p>}
          <button className="btn primary big" onClick={() => setOpened(true)} autoFocus>
            Ouvrir le dossier
          </button>
          <p className="cover-foot">Sources publiques uniquement · aucune donnée privée</p>
        </div>
      </div>
    </div>
  );
}

function CoverField({ label, value, mono, muted }: { label: string; value: React.ReactNode; mono?: boolean; muted?: boolean }) {
  return (
    <div className="cover-field">
      <dt>{label}</dt>
      <dd className={cx(mono && 'mono', muted && 'muted')}>{value}</dd>
    </div>
  );
}
