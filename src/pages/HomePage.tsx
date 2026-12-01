import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import { ALL_BLOOD_GROUPS } from '../utils/bloodCompatibility.ts';
import type {
  BloodGroup,
  HospitalRecord,
  PageRoute,
  PlatformStatsRecord,
} from '../types/raktasetu.ts';

interface HomePageProps {
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
  stats: PlatformStatsRecord | null;
  verifiedHospitals: HospitalRecord[];
}

export const HomePage: React.FC<HomePageProps> = ({
  onNavigate,
  stats,
  verifiedHospitals,
}) => {
  const { t } = useTranslation();
  const [quickBloodGroup, setQuickBloodGroup] = useState<BloodGroup>('O+');
  const [quickCity, setQuickCity] = useState('');

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('find-blood', {
      bloodGroup: quickBloodGroup,
      city: quickCity.trim() || undefined,
    });
  };

  const serviceCards: {
    title: string;
    description: string;
    actionLabel: string;
    route: PageRoute;
    prefill?: RoutePrefill;
  }[] = [
    {
      title: 'Blood Availability Search',
      description: t('findBlood.subtitle'),
      actionLabel: t('home.searchBlood'),
      route: 'find-blood',
    },
    {
      title: 'Blood Center Directory',
      description: t('home.verifiedSubtitle'),
      actionLabel: t('home.openGpsDir'),
      route: 'hospitals',
      prefill: { hospitalTab: 'verified' },
    },
    {
      title: 'Donor Registration',
      description: t('donorRegister.subtitle'),
      actionLabel: t('home.ctaDonor'),
      route: 'donor-register',
    },
    {
      title: 'Blood Donation Camps',
      description: t('awareness.subtitle'),
      actionLabel: t('home.readGuidelines'),
      route: 'awareness',
    },
    {
      title: 'Nearby Finder',
      description: t('hospitals.subtitle'),
      actionLabel: t('home.ctaHospitals'),
      route: 'hospitals',
      prefill: { hospitalTab: 'gps' },
    },
    {
      title: t('emergency.title'),
      description: t('emergency.subtitle'),
      actionLabel: t('home.ctaEmergency'),
      route: 'emergency-request',
      prefill: { emergencyTab: 'submit' },
    },
  ];

  const statItems = [
    { label: t('home.statRequestsReceived'), value: stats?.totalRequests ?? 0 },
    { label: t('home.statRequestsFulfilled'), value: stats?.fulfilledRequests ?? 0 },
    { label: t('home.statActiveDonors'), value: stats?.activeDonors ?? 0 },
    {
      label: t('home.statVerifiedHospitals'),
      value: stats?.verifiedHospitals ?? verifiedHospitals.length,
    },
    { label: t('home.statBloodBanksLinked'), value: stats?.connectedBloodBanks ?? 0 },
  ];

  return (
    <div className="pb-12">
      {/* Official Introduction Banner */}
      <section className="bg-white dark:bg-[#1B1E23] border-b border-[#D9DDE1] dark:border-[#343A42]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-8 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <p className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
                  {t('home.heroEyebrow')}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-[#252525] dark:text-[#ECEEF0] leading-snug text-balance">
                  {t('home.heroTitle')}
                </h1>
                <p className="text-sm sm:text-base text-[#525860] dark:text-[#A3ABB4] leading-relaxed max-w-3xl">
                  {t('home.heroSubtitle')}
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('emergency-request', { emergencyTab: 'submit' })}
                    className="px-5 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-semibold border border-[#7A1F2B] cursor-pointer min-h-[40px]"
                  >
                    {t('home.ctaEmergency')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('find-blood')}
                    className="px-5 py-2.5 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] text-sm font-semibold border border-[#D9DDE1] dark:border-[#343A42] cursor-pointer min-h-[40px]"
                  >
                    {t('home.searchBlood')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('donor-register')}
                    className="px-5 py-2.5 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] text-sm font-semibold border border-[#D9DDE1] dark:border-[#343A42] cursor-pointer min-h-[40px]"
                  >
                    {t('home.ctaDonor')}
                  </button>
                </div>
              </div>

              {/* Official Quick Coordination Notice */}
              <div className="bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-xs font-bold text-[#7A1F2B] dark:text-[#E598A3]">
                    {t('home.heroCardEyebrow')}
                  </h2>
                  <p className="text-xs text-[#252525] dark:text-[#ECEEF0] leading-relaxed">
                    {t('home.heroCardText')}
                  </p>
                </div>
                <div className="text-xs sm:text-right shrink-0 border-t sm:border-t-0 sm:border-l border-[#D9DDE1] dark:border-[#343A42] pt-2 sm:pt-0 sm:pl-4 space-y-0.5">
                  <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                    {t('footer.helpline')}
                  </div>
                  <div className="text-[#525860] dark:text-[#A3ABB4]">{t('footer.email')}</div>
                </div>
              </div>
            </div>

            {/* Official Blood Donation Awareness Poster */}
            <figure className="lg:col-span-4 bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden flex flex-col">
              <div className="bg-[#7A1F2B] text-white px-4 py-2 text-xs font-semibold">
                Voluntary Blood Donation Campaign
              </div>
              <div className="flex-1 bg-[#FAF3E4] dark:bg-[#1B1E23] flex items-center justify-center p-2">
                <img
                  src="/assets/aistudio/..._c3cc81b4.jpeg"
                  alt="Voluntary Blood Donation — Every drop fills an ocean"
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[290px] object-contain"
                />
              </div>
              <figcaption className="px-4 py-2.5 border-t border-[#D9DDE1] dark:border-[#343A42] text-xs text-[#525860] dark:text-[#A3ABB4] flex items-center justify-between gap-2">
                <span>Every Drop Fills an Ocean</span>
                <button
                  type="button"
                  onClick={() => onNavigate('donor-register')}
                  className="font-semibold text-[#7A1F2B] dark:text-[#E598A3] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Pledge to Donate
                </button>
              </figcaption>
            </figure>
          </div>

          {/* Official Platform Statistics Table Strip */}
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#1B1E23] divide-y sm:divide-y-0 sm:divide-x divide-[#D9DDE1] dark:divide-[#343A42]">
            {statItems.map((item) => (
              <div key={item.label} className="p-4">
                <div className="font-mono text-2xl font-bold text-[#7A1F2B] dark:text-[#E598A3] tabular-nums">
                  {Number(item.value || 0).toLocaleString()}
                </div>
                <div className="mt-1 text-xs font-medium text-[#525860] dark:text-[#A3ABB4]">
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-10">
        {/* Blood Availability Quick Search Box */}
        <section
          aria-labelledby="quick-search-heading"
          className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]"
        >
          <div className="bg-[#7A1F2B] text-white px-5 py-3">
            <h2 id="quick-search-heading" className="text-sm font-semibold">
              Blood Availability Search
            </h2>
          </div>
          <form onSubmit={handleQuickSearch} className="p-5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
              <div className="sm:col-span-3">
                <label
                  htmlFor="hero-bg"
                  className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
                >
                  {t('findBlood.labelBloodGroup')}
                </label>
                <select
                  id="hero-bg"
                  value={quickBloodGroup}
                  onChange={(e) => setQuickBloodGroup(e.target.value as BloodGroup)}
                  className="w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm font-mono font-semibold text-[#252525] dark:text-[#ECEEF0] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]"
                >
                  {ALL_BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {t('home.groupOption', { bg })}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-6">
                <label
                  htmlFor="hero-city"
                  className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
                >
                  {t('findBlood.labelCity')}
                </label>
                <input
                  id="hero-city"
                  type="text"
                  value={quickCity}
                  onChange={(e) => setQuickCity(e.target.value)}
                  placeholder={t('home.cityPlaceholder')}
                  className="w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]"
                />
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-semibold border border-[#7A1F2B] cursor-pointer min-h-[38px]"
                >
                  {t('home.searchBlood')}
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* Portal Services Grid */}
        <section aria-labelledby="services-heading" className="space-y-4">
          <div className="border-b border-[#D9DDE1] dark:border-[#343A42] pb-2">
            <h2
              id="services-heading"
              className="font-display text-lg sm:text-xl font-bold text-[#252525] dark:text-[#ECEEF0]"
            >
              Portal Services
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {serviceCards.map((card) => (
              <div
                key={card.title}
                className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <h3 className="font-display text-base font-bold text-[#7A1F2B] dark:text-[#E598A3]">
                    {card.title}
                  </h3>
                  <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed">
                    {card.description}
                  </p>
                </div>
                <div className="pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                  <button
                    type="button"
                    onClick={() => onNavigate(card.route, card.prefill)}
                    className="px-3.5 py-1.5 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold cursor-pointer"
                  >
                    {card.actionLabel}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Official Information About RaktaSetu */}
        <section
          aria-labelledby="about-heading"
          className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-6"
        >
          <div className="border-b border-[#D9DDE1] dark:border-[#343A42] pb-3 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2
                id="about-heading"
                className="font-display text-lg sm:text-xl font-bold text-[#252525] dark:text-[#ECEEF0]"
              >
                {t('home.howTitle')}
              </h2>
              <p className="mt-1 text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('home.howSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('awareness')}
              className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3] hover:underline self-start sm:self-auto cursor-pointer"
            >
              {t('home.readGuidelines')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              { step: t('home.step1Title'), body: t('home.step1Body') },
              { step: t('home.step2Title'), body: t('home.step2Body') },
              { step: t('home.step3Title'), body: t('home.step3Body') },
            ].map((card) => (
              <div
                key={card.step}
                className="border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] rounded-[3px] p-4 space-y-2"
              >
                <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {card.step}
                </h3>
                <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed">
                  {card.body}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#D9DDE1] dark:border-[#343A42]">
            <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0] mb-3">
              {t('home.whyTitle')}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              {[
                { title: t('home.feat1Title'), desc: t('home.feat1Desc') },
                { title: t('home.feat2Title'), desc: t('home.feat2Desc') },
                { title: t('home.feat3Title'), desc: t('home.feat3Desc') },
              ].map((feat) => (
                <div key={feat.title} className="space-y-1">
                  <div className="font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
                    {feat.title}
                  </div>
                  <p className="text-[#525860] dark:text-[#A3ABB4] leading-relaxed">{feat.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Verified Hospitals & Blood Centers Directory Table */}
        <section
          aria-labelledby="verified-dir-heading"
          className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]"
        >
          <div className="px-5 py-4 border-b border-[#D9DDE1] dark:border-[#343A42] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                id="verified-dir-heading"
                className="font-display text-lg font-bold text-[#252525] dark:text-[#ECEEF0]"
              >
                {t('home.verifiedHeading')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] mt-0.5">
                {t('home.verifiedSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hospitals', { hospitalTab: 'gps' })}
              className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              {t('home.openGpsDir')}
            </button>
          </div>

          {verifiedHospitals.length === 0 ? (
            <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('home.noVerifiedTitle')}
                </h3>
                <p className="text-xs text-[#525860] dark:text-[#A3ABB4] max-w-2xl leading-relaxed">
                  {t('home.noVerifiedDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('hospitals', { hospitalTab: 'gps' })}
                className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] whitespace-nowrap self-start cursor-pointer"
              >
                {t('home.exploreNearby')}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Hospital / Blood Center
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      City & Address
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Operating Hours
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Confirmed Blood Groups
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Contact
                    </th>
                    <th className="py-2.5 px-4 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {verifiedHospitals.slice(0, 6).map((h) => (
                    <tr
                      key={h.id}
                      className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                    >
                      <td className="py-2.5 px-4 font-semibold text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42]">
                        <div>{h.name}</div>
                        {h.isSampleData && (
                          <div className="text-[11px] font-normal text-[#525860] dark:text-[#A3ABB4]">
                            {t('common.sampleData')}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42]">
                        <div className="font-medium text-[#252525] dark:text-[#ECEEF0]">
                          {h.city}
                        </div>
                        <div>{h.address}</div>
                      </td>
                      <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                        {h.operatingHours}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {h.availableBloodGroups && h.availableBloodGroups.length > 0
                          ? h.availableBloodGroups.join(', ')
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                        {h.phone}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate('hospitals', { hospitalTab: 'verified' })}
                          className="text-[#7A1F2B] dark:text-[#E598A3] font-semibold hover:underline cursor-pointer"
                        >
                          {t('home.viewOnMap')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Community & Clinical Perspectives */}
        <section aria-labelledby="perspectives-heading" className="space-y-4">
          <div className="border-b border-[#D9DDE1] dark:border-[#343A42] pb-2">
            <h2
              id="perspectives-heading"
              className="font-display text-lg font-bold text-[#252525] dark:text-[#ECEEF0]"
            >
              {t('home.testimonialsTitle')}
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                quote: t('home.testimonial1Quote'),
                name: t('home.testimonial1Name'),
                role: t('home.testimonial1Role'),
              },
              {
                quote: t('home.testimonial2Quote'),
                name: t('home.testimonial2Name'),
                role: t('home.testimonial2Role'),
              },
              {
                quote: t('home.testimonial3Quote'),
                name: t('home.testimonial3Name'),
                role: t('home.testimonial3Role'),
              },
            ].map((item) => (
              <blockquote
                key={item.name}
                className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col justify-between space-y-4"
              >
                <p className="text-xs text-[#252525] dark:text-[#ECEEF0] leading-relaxed">
                  “{item.quote}”
                </p>
                <footer className="pt-3 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                  <div className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">{item.role}</div>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>

        {/* Emergency Dispatch Notice Banner */}
        <section className="bg-[#7A1F2B] text-white border border-[#631822] rounded-[3px] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs font-semibold text-[#F3D5D9]">{t('home.bannerEyebrow')}</div>
            <h2 className="font-display text-lg sm:text-xl font-bold">{t('home.bannerTitle')}</h2>
            <p className="text-xs text-[#F3D5D9] leading-relaxed">{t('home.bannerSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('emergency-request', { emergencyTab: 'submit' })}
              className="px-4 py-2.5 rounded-[3px] bg-white hover:bg-[#F5F6F7] text-[#7A1F2B] text-xs font-bold border border-white cursor-pointer"
            >
              {t('home.requestNow')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('hospitals', { hospitalTab: 'gps' })}
              className="px-4 py-2.5 rounded-[3px] bg-transparent hover:bg-[#631822] text-white text-xs font-semibold border border-white cursor-pointer"
            >
              {t('home.nearbyBanks')}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
