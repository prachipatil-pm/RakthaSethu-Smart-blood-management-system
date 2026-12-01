import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ALL_BLOOD_GROUPS, getCompatibleDonorGroups } from '../utils/bloodCompatibility.ts';
import type { BloodGroup, PageRoute } from '../types/raktasetu.ts';

export const AwarenessPage: React.FC<{ onNavigate: (route: PageRoute) => void }> = ({
  onNavigate,
}) => {
  const { t } = useTranslation();
  const [selectedRecipient, setSelectedRecipient] = useState<BloodGroup>('O+');
  const compatible = getCompatibleDonorGroups(selectedRecipient);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Title Bar */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
            Public Health Information & Voluntary Donation Guidelines
          </p>
          <h1 className="font-display text-2xl font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('awareness.title')}
          </h1>
          <p className="text-xs sm:text-sm text-[#525860] dark:text-[#A3ABB4] max-w-3xl leading-relaxed">
            {t('awareness.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('donor-register')}
          className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] shrink-0 self-start md:self-auto cursor-pointer min-h-[38px]"
        >
          {t('awareness.registerDonorBtn')}
        </button>
      </div>

      {/* Interactive Compatibility Selector & Complete Matrix Table */}
      <section className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
        <div className="bg-[#7A1F2B] text-white px-5 py-3">
          <h2 className="text-sm font-semibold">{t('awareness.compatTitle')}</h2>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
              {t('awareness.compatSubtitle')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ALL_BLOOD_GROUPS.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setSelectedRecipient(bg)}
                  className={`px-3 py-1.5 rounded-[3px] border font-mono text-xs font-bold cursor-pointer ${
                    selectedRecipient === bg
                      ? 'bg-[#7A1F2B] text-white border-[#7A1F2B]'
                      : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] border-[#D9DDE1] dark:border-[#343A42] hover:bg-[#F5F6F7]'
                  }`}
                >
                  {bg}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-[3px] bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] p-4 space-y-1.5">
              <div className="text-xs font-semibold text-[#525860] dark:text-[#A3ABB4]">
                {t('awareness.recipientGroup')}
              </div>
              <div className="font-mono text-2xl font-bold text-[#7A1F2B] dark:text-[#E598A3]">
                {selectedRecipient}
              </div>
              <p className="text-xs text-[#252525] dark:text-[#ECEEF0] leading-relaxed">
                {t('awareness.compatSummaryBefore')}{' '}
                <strong className="font-mono text-[#7A1F2B] dark:text-[#E598A3]">
                  {compatible.join(', ')}
                </strong>{' '}
                {t('awareness.compatSummaryAfter')}
              </p>
            </div>

            <div className="rounded-[3px] bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] p-4 space-y-2">
              <div className="text-xs font-semibold text-[#525860] dark:text-[#A3ABB4]">
                {t('awareness.compatibleDonorGroups')}
              </div>
              <div className="font-mono text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
                {compatible.join(' · ')}
              </div>
              <p className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                {t('awareness.clinicalNote')}
              </p>
            </div>
          </div>

          {/* Complete ABO/Rh Reference Table */}
          <div className="overflow-x-auto border border-[#D9DDE1] dark:border-[#343A42]">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                  <th className="py-2 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Recipient Blood Group
                  </th>
                  <th className="py-2 px-4 font-semibold">Compatible Red Cell Donor Groups</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                {ALL_BLOOD_GROUPS.map((bg) => (
                  <tr
                    key={bg}
                    className={
                      selectedRecipient === bg
                        ? 'bg-[#FDF2F4] dark:bg-[#2C161A]'
                        : 'odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]'
                    }
                  >
                    <td className="py-2 px-4 font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                      {bg}
                    </td>
                    <td className="py-2 px-4 font-mono text-[#252525] dark:text-[#ECEEF0]">
                      {getCompatibleDonorGroups(bg).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Standard Donor Eligibility & Blood Donation Camp Guidelines */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
          <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
            <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
              {t('awareness.eligibilityTitle')}
            </h2>
          </div>
          <div className="p-5 space-y-4">
            <ul className="space-y-2.5 text-xs text-[#252525] dark:text-[#ECEEF0] list-disc list-inside leading-relaxed">
              {[
                t('awareness.elig1'),
                t('awareness.elig2'),
                t('awareness.elig3'),
                t('awareness.elig4'),
                t('awareness.elig5'),
              ].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A]">
              <button
                type="button"
                onClick={() => onNavigate('donor-register')}
                className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
              >
                {t('awareness.registerDonorBtn')}
              </button>
            </div>
          </div>
        </div>

        {/* Blood Donation Camps Information */}
        <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden flex flex-col">
          <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
            <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
              Voluntary Blood Donation Camps & Protocols
            </h2>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-12 gap-4 flex-1 items-start">
            <div className="sm:col-span-7 space-y-3 text-xs text-[#252525] dark:text-[#ECEEF0] leading-relaxed">
              <p className="text-[#525860] dark:text-[#A3ABB4]">
                Licensed hospital blood banks and district blood centers regularly conduct voluntary
                blood donation camps in coordination with community institutions.
              </p>
              <ul className="space-y-2 list-disc list-inside">
                <li>
                  Carry a valid government photo ID when visiting a verified blood center or camp.
                </li>
                <li>
                  All units collected undergo mandatory screening, component separation, and
                  serological cross-matching by licensed medical staff.
                </li>
                <li>
                  Use the Verified Blood Center Directory or Nearby Finder to confirm upcoming camp
                  schedules directly with licensed blood centers in your district.
                </li>
              </ul>
              <div className="pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                <button
                  type="button"
                  onClick={() => onNavigate('hospitals')}
                  className="px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] cursor-pointer"
                >
                  {t('home.openGpsDir')}
                </button>
              </div>
            </div>
            <div className="sm:col-span-5 border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] bg-[#FAF6E8] dark:bg-[#121417] p-1.5">
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-02_at_1.30.52_AM_e36105e1.jpeg"
                alt="World Blood Donor Day voluntary blood donation poster"
                referrerPolicy="no-referrer"
                className="w-full max-h-[220px] object-contain"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Myth vs Fact Structured Table */}
      <section className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
        <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
          <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('awareness.mythFactTitle')}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#F8F9FA] dark:bg-[#20242A] border-b border-[#D9DDE1] dark:border-[#343A42]">
                <th className="py-2.5 px-4 font-semibold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42] w-1/2">
                  {t('awareness.mythLabel')}
                </th>
                <th className="py-2.5 px-4 font-semibold text-[#1F5F3B] dark:text-[#7AD19D] w-1/2">
                  {t('awareness.factLabel')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
              {[
                { myth: t('awareness.myth1'), fact: t('awareness.fact1') },
                { myth: t('awareness.myth2'), fact: t('awareness.fact2') },
                { myth: t('awareness.myth3'), fact: t('awareness.fact3') },
              ].map((item) => (
                <tr
                  key={item.myth}
                  className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                >
                  <td className="py-3 px-4 text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42] leading-relaxed">
                    {item.myth}
                  </td>
                  <td className="py-3 px-4 text-[#252525] dark:text-[#ECEEF0] leading-relaxed">
                    {item.fact}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQs */}
      <section className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
        <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
          <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('awareness.faqTitle')}
          </h2>
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            { q: t('awareness.faq1Q'), a: t('awareness.faq1A') },
            { q: t('awareness.faq2Q'), a: t('awareness.faq2A') },
            { q: t('awareness.faq3Q'), a: t('awareness.faq3A') },
            { q: t('awareness.faq4Q'), a: t('awareness.faq4A') },
          ].map((faq) => (
            <div
              key={faq.q}
              className="border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] rounded-[3px] p-4 space-y-1.5"
            >
              <h3 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">{faq.q}</h3>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
