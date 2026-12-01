import React from 'react';
import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';

export const OfflineIndicator: React.FC = () => {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2214] border border-[#E5CFA3] dark:border-[#5C4724] px-3.5 py-2 text-xs font-medium text-[#7A4F0B] dark:text-[#E6C384]"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>{t('offline.message')}</span>
    </div>
  );
};
