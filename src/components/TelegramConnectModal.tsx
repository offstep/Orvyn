import { Modal, ModalHeader, useModalClose } from './ui';
import { TelegramConnectPanel } from './TelegramConnect';
import { useTelegram } from '../telegram/TelegramContext';

export function TelegramConnectModal({ onClose }: { onClose: () => void }) {
  return <Modal onClose={onClose} label="Connecter mon compte Telegram"><Body /></Modal>;
}

function Body() {
  const close = useModalClose();
  const { refresh } = useTelegram();
  return (
    <div>
      <ModalHeader title="Connecter mon compte Telegram" subtitle="Connexion personnelle chiffrée" />
      <TelegramConnectPanel onConnected={async () => { await refresh(); close(); }} />
    </div>
  );
}
