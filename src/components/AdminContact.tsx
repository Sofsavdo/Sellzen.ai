import { Send } from 'lucide-react';
import { openTelegramChat } from '../lib/telegram';
import { L } from '../i18n';

/** "Admin bilan bog'lanish" tugmasi: bosilganda admin bilan Telegram chati ochiladi. Admin nomi ekranda ko'rsatilmaydi. */
export function AdminContact({ admin, className = 'btn sm' }: { admin: string | null | undefined; className?: string }) {
  const user = admin || 'Medik005';
  return (
    <button type="button" className={className} onClick={() => openTelegramChat(user)}>
      <Send size={14} aria-hidden="true" /> {L('Admin bilan bog‘lanish')}
    </button>
  );
}
