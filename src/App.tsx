import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { AlertTriangle, X } from 'lucide-react';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { RaktaSetuChatbot } from './components/RaktaSetuChatbot.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LocationProvider } from './context/LocationContext.tsx';
import { ThemeProvider, useTheme } from './context/ThemeContext.tsx';
import { isSupportedLanguage } from './i18n.ts';
import { db } from './lib/firebase.ts';
import { AuthPage } from './pages/AuthPage.tsx';
import { AwarenessPage } from './pages/AwarenessPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { DonorRegisterPage } from './pages/DonorRegisterPage.tsx';
import { EmergencyRequestPage } from './pages/EmergencyRequestPage.tsx';
import { FindBloodPage } from './pages/FindBloodPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { HospitalsPage } from './pages/HospitalsPage.tsx';
import type {
  BloodGroup,
  HospitalRecord,
  PageRoute,
  PlatformStatsRecord,
} from './types/raktasetu.ts';

// Stable array reference so APIProvider does not re-run loader effect on parent re-renders
const MAPS_LIBRARIES: string[] = ['places', 'marker'];

export function getConfiguredGoogleMapsApiKey(): string {
  const key = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  return key && key !== 'MY_GOOGLE_MAPS_API_KEY' ? key : '';
}

export interface RoutePrefill {
  bloodGroup?: BloodGroup;
  city?: string;
  hospitalTab?: 'gps' | 'verified' | 'inventory' | 'register';
  emergencyTab?: 'submit' | 'track';
}

function AppShell() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const { setThemePreference } = useTheme();
  const hydratedUidRef = useRef<string | null>(null);

  const [activeRoute, setActiveRoute] = useState<PageRoute>('home');
  const [routePrefill, setRoutePrefill] = useState<RoutePrefill>({});
  const [quotaBannerVisible, setQuotaBannerVisible] = useState(false);

  const [verifiedHospitals, setVerifiedHospitals] = useState<HospitalRecord[]>([]);
  const [stats, setStats] = useState<PlatformStatsRecord | null>(null);

  // Hydrate saved user theme/language preference from Firestore once per signed-in uid
  useEffect(() => {
    if (!profile?.uid) {
      hydratedUidRef.current = null;
      return;
    }
    if (hydratedUidRef.current === profile.uid) return;
    hydratedUidRef.current = profile.uid;

    if (
      profile.preferredTheme === 'light' ||
      profile.preferredTheme === 'dark' ||
      profile.preferredTheme === 'system'
    ) {
      setThemePreference(profile.preferredTheme);
    }
    if (profile.preferredLanguage && isSupportedLanguage(profile.preferredLanguage)) {
      if (i18n.language !== profile.preferredLanguage) {
        void i18n.changeLanguage(profile.preferredLanguage);
      }
    }
  }, [profile, setThemePreference, i18n]);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaBannerVisible(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const fetchStatsSummary = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'platformStats', 'summary'));
      if (snap.exists()) {
        setStats(snap.data() as PlatformStatsRecord);
      }
    } catch {
      // Non-fatal if stats summary document has not been synced yet
    }
  }, []);

  useEffect(() => {
    void fetchStatsSummary();

    const hospitalsQuery = query(
      collection(db, 'hospitals'),
      where('verificationStatus', '==', 'verified')
    );
    const unsubHospitals = onSnapshot(
      hospitalsQuery,
      (snap) => {
        setVerifiedHospitals(snap.docs.map((d) => d.data() as HospitalRecord));
      },
      () => {
        // Gracefully ignore transient offline listener issues for public directory
      }
    );

    const unsubStats = onSnapshot(
      doc(db, 'platformStats', 'summary'),
      (snap) => {
        if (snap.exists()) {
          setStats(snap.data() as PlatformStatsRecord);
        }
      },
      () => {
        // Non-fatal
      }
    );

    return () => {
      unsubHospitals();
      unsubStats();
    };
  }, [fetchStatsSummary]);

  const handleNavigate = useCallback((route: PageRoute, prefill?: RoutePrefill) => {
    setRoutePrefill(prefill || {});
    setActiveRoute(route);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F6F7] dark:bg-[#121417] text-[#252525] dark:text-[#ECEEF0]">
      {/* Google Maps Quota Exceeded Notice */}
      {quotaBannerVisible && (
        <div
          role="alert"
          className="bg-[#FDF7EB] dark:bg-[#2B2212] border-b border-[#E5CFA3] dark:border-[#523F1E] px-4 py-2.5 text-xs md:text-sm text-[#7A4F0B] dark:text-[#E8C47A] sticky top-0 z-50"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Google Maps Platform quota reached. If you are the app owner, visit{' '}
                <a
                  href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-[#5C3A06] dark:text-[#F5DC9F]"
                >
                  maps developer site
                </a>{' '}
                for instructions to update your account.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setQuotaBannerVisible(false)}
              aria-label={t('quota.dismissAria')}
              className="p-1 text-[#7A4F0B] dark:text-[#E8C47A] hover:underline shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <Navbar activeRoute={activeRoute} onNavigate={handleNavigate} />

      <main id="main-content" className="flex-1">
        <ErrorBoundary
          key={activeRoute}
          compact
          title={t('errorBoundary.sectionUnavailable')}
        >
          {activeRoute === 'home' && (
            <HomePage
              onNavigate={handleNavigate}
              stats={stats}
              verifiedHospitals={verifiedHospitals}
            />
          )}
          {activeRoute === 'auth' && <AuthPage onNavigate={handleNavigate} />}
          {activeRoute === 'donor-register' && <DonorRegisterPage onNavigate={handleNavigate} />}
          {activeRoute === 'find-blood' && (
            <FindBloodPage
              onNavigate={handleNavigate}
              initialBloodGroup={routePrefill.bloodGroup}
              initialCity={routePrefill.city}
            />
          )}
          {activeRoute === 'emergency-request' && (
            <EmergencyRequestPage
              onNavigate={handleNavigate}
              initialBloodGroup={routePrefill.bloodGroup}
              initialCity={routePrefill.city}
              initialTab={routePrefill.emergencyTab}
            />
          )}
          {activeRoute === 'hospitals' && (
            <HospitalsPage
              onNavigate={handleNavigate}
              verifiedHospitals={verifiedHospitals}
              initialTab={routePrefill.hospitalTab}
              initialBloodGroup={routePrefill.bloodGroup}
            />
          )}
          {activeRoute === 'awareness' && <AwarenessPage onNavigate={handleNavigate} />}
          {activeRoute === 'dashboard' && (
            <DashboardPage onNavigate={handleNavigate} onStatsUpdated={fetchStatsSummary} />
          )}
        </ErrorBoundary>
      </main>

      <Footer onNavigate={handleNavigate} />
      <ErrorBoundary compact title={t('errorBoundary.assistantUnavailable')}>
        <RaktaSetuChatbot
          onNavigate={handleNavigate}
          verifiedHospitals={verifiedHospitals}
          stats={stats}
        />
      </ErrorBoundary>
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const mapsApiKey = getConfiguredGoogleMapsApiKey();

  const content = (
    <AuthProvider>
      <LocationProvider>
        <AppShell />
      </LocationProvider>
    </AuthProvider>
  );

  return (
    <ErrorBoundary>
      <ThemeProvider>
        {mapsApiKey ? (
          <APIProvider
            apiKey={mapsApiKey}
            libraries={MAPS_LIBRARIES}
            language="en"
            region="IN"
          >
            {content}
          </APIProvider>
        ) : (
          content
        )}
      </ThemeProvider>
    </ErrorBoundary>
  );
}
