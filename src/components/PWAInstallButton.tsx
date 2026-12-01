import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { t } = useTranslation();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] dark:hover:bg-[#2D323A] font-medium whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
        }`}
      >
        <Download className="w-3.5 h-3.5 text-[#7A1F2B] dark:text-[#E598A3] shrink-0" />
        <span>{t('pwa.installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] dark:hover:bg-[#2D323A] font-medium whitespace-nowrap shrink-0 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-sm'
          }`}
        >
          <Download className="w-3.5 h-3.5 text-[#7A1F2B] dark:text-[#E598A3] shrink-0" />
          <span>{t('pwa.installIOS')}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-[3px] bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 bg-[#7A1F2B] text-white">
                <h3 className="text-sm font-bold">{t('pwa.iosTitle')}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-[3px] text-[#F2DCE0] hover:text-white hover:bg-[#631822]"
                  aria-label={t('pwa.iosCloseAria')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5">
                <p className="text-sm text-[#525860] dark:text-[#A3ACB7] leading-relaxed">
                  {t('pwa.iosStep1')}
                  <br />
                  {t('pwa.iosStep2')}
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-4 w-full rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] py-2 text-sm font-medium text-white"
                >
                  {t('pwa.gotIt')}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
