import React from 'react';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import type { PageRoute } from '../types/raktasetu.ts';
import { RaktaSetuLogoMark } from './Navbar.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export const Footer: React.FC<{
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
}> = ({ onNavigate }) => {
  const { t } = useTranslation();

  return (
    <footer className="bg-[#252525] text-[#E2E5E9] border-t-4 border-[#7A1F2B]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <RaktaSetuLogoMark className="w-8 h-8 shrink-0" />
              <div>
                <div className="font-display text-base font-bold text-white leading-tight">
                  {t('common.brand')}
                </div>
                <div className="text-xs text-[#C2C7CE]">{t('common.tagline')}</div>
              </div>
            </div>
            <p className="text-xs text-[#C2C7CE] leading-relaxed max-w-md">
              {t('footer.description')}
            </p>
            <div className="pt-1">
              <PWAInstallButton compact />
            </div>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-sm font-semibold text-white mb-3 pb-1.5 border-b border-[#3D4249]">
              {t('footer.platformHeading')}
            </h3>
            <ul className="space-y-2 text-xs text-[#D1D5DB]">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('find-blood')}
                  className="hover:text-white hover:underline text-left cursor-pointer"
                >
                  {t('footer.linkFindBlood')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('hospitals', { hospitalTab: 'verified' })}
                  className="hover:text-white hover:underline text-left cursor-pointer"
                >
                  {t('footer.linkHospitals')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('emergency-request', { emergencyTab: 'submit' })}
                  className="hover:text-white hover:underline text-left cursor-pointer"
                >
                  {t('footer.linkEmergency')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('donor-register')}
                  className="hover:text-white hover:underline text-left cursor-pointer"
                >
                  {t('footer.linkDonorRegister')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('awareness')}
                  className="hover:text-white hover:underline text-left cursor-pointer"
                >
                  {t('footer.linkAwareness')}
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="text-sm font-semibold text-white mb-3 pb-1.5 border-b border-[#3D4249]">
              {t('footer.supportHeading')}
            </h3>
            <ul className="space-y-2 text-xs text-[#D1D5DB]">
              <li>
                <span className="text-[#A3ABB4]">Helpline: </span>
                <span className="font-medium text-white">{t('footer.helpline')}</span>
              </li>
              <li>
                <span className="text-[#A3ABB4]">Email: </span>
                <span className="font-medium text-white">{t('footer.email')}</span>
              </li>
              <li className="pt-1 text-[#A3ABB4] leading-relaxed">
                {t('footer.mapsNoticeBefore')}{' '}
                <a
                  href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[#D1D5DB] hover:text-white"
                >
                  {t('footer.mapsTerms')}
                </a>{' '}
                {t('footer.mapsNoticeMid')}{' '}
                <a
                  href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[#D1D5DB] hover:text-white"
                >
                  {t('footer.privacyPolicy')}
                </a>
                .
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-[#3D4249] text-xs text-[#B5BCC4] leading-relaxed">
          {t('footer.clinicalNotice')}
        </div>

        <div className="mt-5 pt-4 border-t border-[#3D4249] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#A3ABB4]">
          <span>{t('footer.copyright', { year: new Date().getFullYear() })}</span>
          <span>{t('footer.motto')}</span>
        </div>
      </div>
    </footer>
  );
};
