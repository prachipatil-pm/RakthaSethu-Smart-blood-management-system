import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Menu, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { isSupportedLanguage, SUPPORTED_LANGUAGES } from '../i18n.ts';
import type { LanguageCode, PageRoute, ThemePreference } from '../types/raktasetu.ts';

interface NavbarProps {
  activeRoute: PageRoute;
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
}

type DropdownId = 'blood' | 'centers' | 'donate' | null;

export const RaktaSetuLogoMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <rect width="64" height="64" rx="4" fill="#7A1F2B" />
    <path
      d="M32 12C32 12 19 27.5 19 37.5C19 44.68 24.82 50.5 32 50.5C39.18 50.5 45 44.68 45 37.5C45 27.5 32 12 32 12Z"
      fill="#FFFFFF"
    />
    <path
      d="M24 39C26.2 35.2 29 33.5 32 33.5C35 33.5 37.8 35.2 40 39"
      stroke="#7A1F2B"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <path d="M32 29.5V37.5M28 33.5H36" stroke="#7A1F2B" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = ({ activeRoute, onNavigate }) => {
  const { t, i18n } = useTranslation();
  const { firebaseUser, profile, unreadCount, updateUserProfile } = useAuth();
  const { themePreference, setThemePreference } = useTheme();

  const [openDropdown, setOpenDropdown] = useState<DropdownId>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const handleSelectTheme = (nextTheme: ThemePreference) => {
    setThemePreference(nextTheme);
    if (firebaseUser) {
      void updateUserProfile({ preferredTheme: nextTheme }).catch(() => {
        // Local theme preference already persisted in localStorage
      });
    }
  };

  const handleSelectLanguage = (nextLang: string) => {
    if (!isSupportedLanguage(nextLang)) return;
    void i18n.changeLanguage(nextLang);
    if (firebaseUser) {
      void updateUserProfile({ preferredLanguage: nextLang as LanguageCode }).catch(() => {
        // Local language preference already persisted in localStorage
      });
    }
  };

  const go = (route: PageRoute, prefill?: RoutePrefill) => {
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    onNavigate(route, prefill);
  };

  const currentLang: LanguageCode = isSupportedLanguage(i18n.language) ? i18n.language : 'en';

  const navCategories: {
    id: Exclude<DropdownId, null>;
    label: string;
    activeRoutes: PageRoute[];
    items: { label: string; route: PageRoute; prefill?: RoutePrefill }[];
  }[] = [
    {
      id: 'blood',
      label: t('nav.findBlood'),
      activeRoutes: ['find-blood', 'emergency-request'],
      items: [
        { label: t('footer.linkFindBlood'), route: 'find-blood' },
        {
          label: t('footer.linkEmergency'),
          route: 'emergency-request',
          prefill: { emergencyTab: 'submit' },
        },
        {
          label: t('emergency.tabTrack', { count: 0 }).replace(' (0)', ''),
          route: 'emergency-request',
          prefill: { emergencyTab: 'track' },
        },
      ],
    },
    {
      id: 'centers',
      label: t('nav.hospitals'),
      activeRoutes: ['hospitals'],
      items: [
        {
          label: t('hospitals.tabGps'),
          route: 'hospitals',
          prefill: { hospitalTab: 'gps' },
        },
        {
          label: t('hospitals.title'),
          route: 'hospitals',
          prefill: { hospitalTab: 'verified' },
        },
        {
          label: t('hospitals.tabRegister'),
          route: 'hospitals',
          prefill: { hospitalTab: 'register' },
        },
      ],
    },
    {
      id: 'donate',
      label: t('nav.becomeDonor'),
      activeRoutes: ['donor-register', 'awareness'],
      items: [
        { label: t('footer.linkDonorRegister'), route: 'donor-register' },
        { label: t('footer.linkAwareness'), route: 'awareness' },
      ],
    },
  ];

  return (
    <header className="bg-white dark:bg-[#1B1E23] border-b border-[#D9DDE1] dark:border-[#343A42]">
      {/* Official Top Utility Bar */}
      <div className="bg-[#F5F6F7] dark:bg-[#121417] border-b border-[#D9DDE1] dark:border-[#343A42] text-xs text-[#252525] dark:text-[#ECEEF0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="#main-content"
              className="text-[#525860] dark:text-[#A3ABB4] hover:text-[#252525] dark:hover:text-white underline hidden sm:inline"
            >
              Skip to Main Content
            </a>
            <span className="text-[#D9DDE1] dark:text-[#343A42] hidden sm:inline" aria-hidden="true">
              |
            </span>
            <span className="font-medium truncate">{t('footer.helpline')}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Language Selector */}
            <label htmlFor="portal-lang" className="sr-only">
              {t('lang.selectLanguage')}
            </label>
            <select
              id="portal-lang"
              aria-label={t('lang.selectLanguage')}
              value={currentLang}
              onChange={(e) => handleSelectLanguage(e.target.value)}
              className="border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#1B1E23] text-[#252525] dark:text-[#ECEEF0] rounded-[3px] px-2 py-1 text-xs font-medium focus:outline-none focus:border-[#7A1F2B] cursor-pointer"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel}
                </option>
              ))}
            </select>

            {/* Theme Selector */}
            <label htmlFor="portal-theme" className="sr-only">
              {t('theme.label')}
            </label>
            <select
              id="portal-theme"
              aria-label={t('theme.label')}
              value={themePreference}
              onChange={(e) => handleSelectTheme(e.target.value as ThemePreference)}
              className="border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#1B1E23] text-[#252525] dark:text-[#ECEEF0] rounded-[3px] px-2 py-1 text-xs font-medium focus:outline-none focus:border-[#7A1F2B] cursor-pointer"
            >
              <option value="light">{t('theme.light')}</option>
              <option value="dark">{t('theme.dark')}</option>
              <option value="system">{t('theme.system')}</option>
            </select>
          </div>
        </div>
      </div>

      {/* Portal Identity Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => go('home')}
          className="flex items-center gap-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A1F2B]"
        >
          <RaktaSetuLogoMark className="w-10 h-10 shrink-0" />
          <div>
            <div className="font-display text-lg sm:text-xl font-bold text-[#7A1F2B] dark:text-[#E598A3] leading-tight tracking-tight">
              {t('common.brand')}
            </div>
            <div className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-snug">
              {t('common.tagline')}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => go('emergency-request', { emergencyTab: 'submit' })}
            className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] whitespace-nowrap cursor-pointer min-h-[36px]"
          >
            {t('home.ctaEmergency')}
          </button>

          {firebaseUser ? (
            <button
              type="button"
              onClick={() => go('dashboard')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold whitespace-nowrap cursor-pointer min-h-[36px]"
            >
              <span className="max-w-[120px] truncate">
                {profile?.fullName?.split(' ')[0] || t('nav.account')}
              </span>
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-[#7A1F2B] dark:text-[#E598A3]">
                  ({unreadCount})
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go('auth')}
              className="inline-flex items-center px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold whitespace-nowrap cursor-pointer min-h-[36px]"
            >
              {t('nav.signIn')}
            </button>
          )}

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={t('nav.menu')}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center p-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] min-h-[36px] min-w-[36px] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Official Horizontal Maroon Navigation Bar with Category Dropdowns */}
      <div
        ref={navRef}
        className="hidden md:block bg-[#7A1F2B] text-white border-t border-[#631822]"
      >
        <nav
          aria-label="Primary portal navigation"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center"
        >
          <button
            type="button"
            onClick={() => go('home')}
            className={`px-4 py-3 text-sm font-medium whitespace-nowrap cursor-pointer border-r border-[#8E303D] ${
              activeRoute === 'home' ? 'bg-[#5A151E] font-semibold' : 'hover:bg-[#631822]'
            }`}
          >
            {t('nav.home')}
          </button>

          {navCategories.map((cat) => {
            const isOpen = openDropdown === cat.id;
            const isActive = cat.activeRoutes.includes(activeRoute);
            return (
              <div key={cat.id} className="relative">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={() => setOpenDropdown(isOpen ? null : cat.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap cursor-pointer border-r border-[#8E303D] ${
                    isActive || isOpen ? 'bg-[#5A151E] font-semibold' : 'hover:bg-[#631822]'
                  }`}
                >
                  <span>{cat.label}</span>
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {isOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 top-full z-50 w-64 bg-white dark:bg-[#1B1E23] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42]"
                  >
                    {cat.items.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        role="menuitem"
                        onClick={() => go(item.route, item.prefill)}
                        className="w-full text-left px-4 py-2.5 text-sm border-b last:border-b-0 border-[#EBEEF0] dark:border-[#2C313A] hover:bg-[#F5F6F7] dark:hover:bg-[#24282F] cursor-pointer block"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => go('awareness')}
            className={`px-4 py-3 text-sm font-medium whitespace-nowrap cursor-pointer border-r border-[#8E303D] ${
              activeRoute === 'awareness' ? 'bg-[#5A151E] font-semibold' : 'hover:bg-[#631822]'
            }`}
          >
            {t('nav.awareness')}
          </button>

          <button
            type="button"
            onClick={() => go('dashboard')}
            className={`px-4 py-3 text-sm font-medium whitespace-nowrap cursor-pointer border-r border-[#8E303D] ${
              activeRoute === 'dashboard' ? 'bg-[#5A151E] font-semibold' : 'hover:bg-[#631822]'
            }`}
          >
            {t('nav.dashboard')}
          </button>
        </nav>
      </div>

      {/* Simple Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden bg-white dark:bg-[#1B1E23] border-t border-[#D9DDE1] dark:border-[#343A42] px-4 py-3 space-y-3"
        >
          <div className="flex flex-col border border-[#D9DDE1] dark:border-[#343A42] divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
            <button
              type="button"
              onClick={() => go('home')}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'home'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('nav.home')}
            </button>
            <button
              type="button"
              onClick={() => go('find-blood')}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'find-blood'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('footer.linkFindBlood')}
            </button>
            <button
              type="button"
              onClick={() => go('emergency-request', { emergencyTab: 'submit' })}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'emergency-request'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('footer.linkEmergency')}
            </button>
            <button
              type="button"
              onClick={() => go('hospitals', { hospitalTab: 'gps' })}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'hospitals'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('hospitals.title')}
            </button>
            <button
              type="button"
              onClick={() => go('donor-register')}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'donor-register'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('footer.linkDonorRegister')}
            </button>
            <button
              type="button"
              onClick={() => go('awareness')}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'awareness'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('nav.awareness')}
            </button>
            <button
              type="button"
              onClick={() => go('dashboard')}
              className={`px-3.5 py-2.5 text-left text-sm font-medium cursor-pointer ${
                activeRoute === 'dashboard'
                  ? 'bg-[#7A1F2B] text-white font-semibold'
                  : 'text-[#252525] dark:text-[#ECEEF0]'
              }`}
            >
              {t('nav.dashboard')}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
};
