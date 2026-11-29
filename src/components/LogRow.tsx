import { LuEye, LuSend, LuActivity, LuShieldAlert, LuClock } from 'react-icons/lu';
import { relativeTime } from '../lib';
import type { LogEntry } from '../types';

const KIND_ICON = { observation: LuEye, publication: LuSend, profil: LuActivity, important: LuShieldAlert, systeme: LuClock } as const;

export function LogRow({ entry, onOpen }: { entry: LogEntry; onOpen?: () => void }) {
  const Icon = KIND_ICON[entry.kind];
  return (
    <button className="list-row" onClick={onOpen} disabled={!onOpen}>
      <span className={`mini-icon k-${entry.kind}`}><Icon size={18} /></span>
      <span className="list-main">
        <span className="list-title">{entry.title}</span>
        {entry.detail && <span className="list-sub">{entry.detail}</span>}
      </span>
      <span className="list-time">{relativeTime(entry.at)}</span>
    </button>
  );
}
