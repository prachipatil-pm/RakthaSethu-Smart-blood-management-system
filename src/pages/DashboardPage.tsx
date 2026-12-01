import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import { HospitalInventoryManager } from '../components/HospitalInventoryManager.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useLocation } from '../context/LocationContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import { isSupportedLanguage, SUPPORTED_LANGUAGES } from '../i18n.ts';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  BloodBankRecord,
  BloodGroup,
  BloodRequestRecord,
  DonationHistoryRecord,
  DonorRecord,
  HospitalRecord,
  LanguageCode,
  PageRoute,
  RequestStatus,
  ThemePreference,
  UserProfile,
  UserRole,
  VerificationRequestRecord,
} from '../types/raktasetu.ts';
import { ALL_BLOOD_GROUPS, isCompatibleDonor } from '../utils/bloodCompatibility.ts';
import { calculateDistanceKm } from '../utils/geo.ts';

interface DashboardPageProps {
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
  onStatsUpdated?: () => void;
}

type DashTab = 'overview' | 'donor' | 'hospital' | 'notifications' | 'settings' | 'admin';

const ALL_STATUSES: RequestStatus[] = [
  'Pending',
  'Matching',
  'Donor Found',
  'Blood Arranged',
  'Completed',
  'Cancelled',
];

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigate,
  onStatsUpdated,
}) => {
  const { t, i18n } = useTranslation();
  const { themePreference, setThemePreference } = useTheme();
  const {
    firebaseUser,
    profile,
    donorProfile,
    notifications,
    unreadCount,
    isAdmin,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
    updateUserProfile,
    markNotificationRead,
  } = useAuth();
  const { location, requestLiveGPS } = useLocation();

  const [tab, setTab] = useState<DashTab>('overview');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [myRequests, setMyRequests] = useState<BloodRequestRecord[]>([]);
  const [nearbyRequests, setNearbyRequests] = useState<BloodRequestRecord[]>([]);
  const [donationHistory, setDonationHistory] = useState<DonationHistoryRecord[]>([]);
  const [ownedHospitals, setOwnedHospitals] = useState<HospitalRecord[]>([]);
  const [myVerifications, setMyVerifications] = useState<VerificationRequestRecord[]>([]);

  const [togglingAvail, setTogglingAvail] = useState(false);
  const [respondingReqId, setRespondingReqId] = useState<string | null>(null);
  const [donHospital, setDonHospital] = useState('');
  const [donCity, setDonCity] = useState('');
  const [donDate, setDonDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [donUnits, setDonUnits] = useState(1);
  const [loggingDonation, setLoggingDonation] = useState(false);

  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBloodGroup, setEditBloodGroup] = useState<BloodGroup | 'Unknown'>('Unknown');
  const [editCity, setEditCity] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const [adminLoading, setAdminLoading] = useState(false);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminDonors, setAdminDonors] = useState<DonorRecord[]>([]);
  const [adminHospitals, setAdminHospitals] = useState<HospitalRecord[]>([]);
  const [adminBanks, setAdminBanks] = useState<BloodBankRecord[]>([]);
  const [adminRequests, setAdminRequests] = useState<BloodRequestRecord[]>([]);
  const [adminVerifications, setAdminVerifications] = useState<VerificationRequestRecord[]>([]);
  const [syncingStats, setSyncingStats] = useState(false);

  const didInitTabRef = useRef(false);

  const currentLang: LanguageCode = isSupportedLanguage(i18n.language) ? i18n.language : 'en';

  useEffect(() => {
    if (profile) {
      setEditName((prev) => prev || profile.fullName || '');
      setEditPhone((prev) => prev || profile.phone || '');
      setEditBloodGroup((prev) => (prev === 'Unknown' ? profile.bloodGroup || 'Unknown' : prev));
      setEditCity((prev) => prev || profile.city || '');
      if (!didInitTabRef.current) {
        didInitTabRef.current = true;
        if (isAdmin) setTab('admin');
        else if (profile.role === 'donor') setTab('donor');
        else if (profile.role === 'hospital') setTab('hospital');
      }
    }
  }, [profile, isAdmin]);

  const loadPersonalData = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const [myReqSnap, activeReqSnap, historySnap, hospSnap, verSnap] = await Promise.all([
        getDocs(query(collection(db, 'bloodRequests'), where('requesterUid', '==', firebaseUser.uid))),
        getDocs(
          query(
            collection(db, 'bloodRequests'),
            where('status', 'in', ['Pending', 'Matching', 'Donor Found', 'Blood Arranged', 'Completed'])
          )
        ),
        getDocs(query(collection(db, 'donationHistory'), where('donorUid', '==', firebaseUser.uid))),
        getDocs(query(collection(db, 'hospitals'), where('ownerUid', '==', firebaseUser.uid))),
        getDocs(query(collection(db, 'verificationRequests'), where('applicantUid', '==', firebaseUser.uid))),
      ]);

      setMyRequests(myReqSnap.docs.map((d) => d.data() as BloodRequestRecord));
      setNearbyRequests(activeReqSnap.docs.map((d) => d.data() as BloodRequestRecord));
      setDonationHistory(historySnap.docs.map((d) => d.data() as DonationHistoryRecord));
      setOwnedHospitals(hospSnap.docs.map((d) => d.data() as HospitalRecord));
      setMyVerifications(verSnap.docs.map((d) => d.data() as VerificationRequestRecord));
    } catch (err) {
      setErrorMsg(t('dashboard.errLoadPersonal'));
      try {
        handleFirestoreError(err, OperationType.LIST, 'dashboard-personal');
      } catch {
        // Logged cleanly
      }
    }
  }, [firebaseUser, t]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    try {
      const [uSnap, dSnap, hSnap, bSnap, rSnap, vSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'donors')),
        getDocs(collection(db, 'hospitals')),
        getDocs(collection(db, 'bloodBanks')),
        getDocs(collection(db, 'bloodRequests')),
        getDocs(collection(db, 'verificationRequests')),
      ]);

      setAdminUsers(uSnap.docs.map((d) => d.data() as UserProfile));
      setAdminDonors(dSnap.docs.map((d) => d.data() as DonorRecord));
      setAdminHospitals(hSnap.docs.map((d) => d.data() as HospitalRecord));
      setAdminBanks(bSnap.docs.map((d) => d.data() as BloodBankRecord));
      setAdminRequests(rSnap.docs.map((d) => d.data() as BloodRequestRecord));
      setAdminVerifications(vSnap.docs.map((d) => d.data() as VerificationRequestRecord));
    } catch (err) {
      setErrorMsg(t('dashboard.errLoadAdmin'));
      try {
        handleFirestoreError(err, OperationType.LIST, 'dashboard-admin');
      } catch {
        // Caught for UI banner
      }
    } finally {
      setAdminLoading(false);
    }
  }, [isAdmin, t]);

  useEffect(() => {
    if (firebaseUser) {
      void loadPersonalData();
      if (isAdmin) void loadAdminData();
    }
  }, [firebaseUser, isAdmin, loadPersonalData, loadAdminData]);

  const handleToggleDonorAvailability = async () => {
    if (!firebaseUser || !donorProfile) return;
    setTogglingAvail(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateDoc(doc(db, 'donors', firebaseUser.uid), {
        isAvailable: !donorProfile.isAvailable,
        updatedAt: serverTimestamp(),
      });
      setFeedback(
        !donorProfile.isAvailable
          ? t('dashboard.feedbackAvailOn')
          : t('dashboard.feedbackAvailOff')
      );
    } catch {
      setErrorMsg(t('dashboard.errToggleAvail'));
    } finally {
      setTogglingAvail(false);
    }
  };

  const handleLogDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !donorProfile) return;
    setLoggingDonation(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const histId = `don_${Date.now()}`;
      const batch = writeBatch(db);
      batch.set(doc(db, 'donationHistory', histId), {
        id: histId,
        donorUid: firebaseUser.uid,
        hospitalName: donHospital.trim(),
        city: donCity.trim() || donorProfile.city,
        bloodGroup: donorProfile.bloodGroup,
        units: Math.min(Math.max(Number(donUnits) || 1, 1), 5),
        donationDate: donDate,
        verifiedByHospital: false,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'donors', firebaseUser.uid), {
        lastDonationDate: donDate,
        totalDonations: (donorProfile.totalDonations || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setDonHospital('');
      setFeedback(t('dashboard.feedbackDonationLogged'));
      await loadPersonalData();
    } catch {
      setErrorMsg(t('dashboard.errDonationLog'));
    } finally {
      setLoggingDonation(false);
    }
  };

  const handleRespondToRequest = async (req: BloodRequestRecord) => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setErrorMsg(t('dashboard.errVerifyRespond'));
      return;
    }
    setRespondingReqId(req.id);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'bloodRequests', req.id), {
        status: 'Donor Found',
        responderUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      const notifId = `notif_${Date.now()}_${req.requesterUid.slice(0, 5)}`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: req.requesterUid,
        senderUid: firebaseUser.uid,
        title: `Donor Responded for ${req.requestCode}`,
        message: `${donorProfile?.displayLabel || profile?.fullName || 'A verified donor'} (${donorProfile?.bloodGroup || profile?.bloodGroup || req.requiredBloodGroup}) responded to your request at ${req.hospitalName}.`,
        type: 'status_update',
        relatedRequestId: req.id,
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback(t('dashboard.feedbackResponseSent', { code: req.requestCode }));
      await loadPersonalData();
    } catch {
      setErrorMsg(t('dashboard.errRespond'));
    } finally {
      setRespondingReqId(null);
    }
  };

  const handleSelectThemeInSettings = (pref: ThemePreference) => {
    setThemePreference(pref);
    if (firebaseUser) {
      void updateUserProfile({ preferredTheme: pref }).catch(() => {
        // Persisted locally in localStorage
      });
    }
  };

  const handleSelectLanguageInSettings = (lang: LanguageCode) => {
    void i18n.changeLanguage(lang);
    if (firebaseUser) {
      void updateUserProfile({ preferredLanguage: lang }).catch(() => {
        // Persisted locally in localStorage
      });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      await updateUserProfile({
        fullName: editName.trim(),
        phone: editPhone.trim(),
        bloodGroup: editBloodGroup,
        city: editCity.trim(),
        preferredTheme: themePreference,
        preferredLanguage: currentLang,
        ...(location ? { lat: location.lat, lng: location.lng } : {}),
      });
      setFeedback(t('dashboard.feedbackSettingsSaved'));
    } catch {
      setErrorMsg(t('dashboard.errSettingsSave'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleVerificationDecision = async (
    ver: VerificationRequestRecord,
    decision: 'approved' | 'rejected'
  ) => {
    if (!isAdmin || !firebaseUser) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'verificationRequests', ver.id), {
        status: decision,
        adminNotes:
          decision === 'approved'
            ? 'Verified by RaktaSetu Admin.'
            : 'License details could not be confirmed.',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'hospitals', ver.hospitalId), {
        verificationStatus: decision === 'approved' ? 'verified' : 'rejected',
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved') {
        const hosp = adminHospitals.find((h) => h.id === ver.hospitalId);
        if (hosp) {
          const bankId = `bank_${hosp.id}`;
          batch.set(doc(db, 'bloodBanks', bankId), {
            id: bankId,
            ownerUid: hosp.ownerUid,
            hospitalId: hosp.id,
            name: hosp.bloodBankName || `${hosp.name} Blood Bank`,
            address: hosp.address,
            city: hosp.city,
            phone: hosp.phone,
            lat: hosp.lat,
            lng: hosp.lng,
            operatingHours: hosp.operatingHours,
            availableBloodGroups: hosp.availableBloodGroups || [],
            ...(hosp.bloodInventory ? { bloodInventory: hosp.bloodInventory } : {}),
            ...(hosp.bloodInventory ? { inventoryUpdatedAt: serverTimestamp() } : {}),
            unitsConfirmed: Boolean(
              hosp.bloodInventory && Object.values(hosp.bloodInventory).some((v) => (v ?? 0) > 0)
            ),
            verificationStatus: 'verified',
            isSampleData: Boolean(hosp.isSampleData),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const notifId = `notif_${Date.now()}_ver`;
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: ver.applicantUid,
        senderUid: firebaseUser.uid,
        title: `Facility Verification ${decision === 'approved' ? 'Approved' : 'Declined'}`,
        message: `${ver.organizationName} has been ${decision} by RaktaSetu Administration.`,
        type: 'verification',
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setFeedback(
        t('dashboard.feedbackVerifDecision', {
          name: ver.organizationName,
          decision: t(`verificationStatus.${decision}`),
        })
      );
      await loadAdminData();
    } catch {
      setErrorMsg(t('dashboard.errVerifDecision'));
    }
  };

  const handleAdminRequestStatus = async (reqId: string, status: RequestStatus) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'bloodRequests', reqId), {
        status,
        updatedAt: serverTimestamp(),
      });
      await loadAdminData();
    } catch {
      setErrorMsg(t('dashboard.errUpdateReqStatus'));
    }
  };

  const handleAdminUserUpdate = async (uid: string, patch: { verified?: boolean; role?: UserRole }) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'users', uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await loadAdminData();
      setFeedback(t('dashboard.feedbackUserUpdated'));
    } catch {
      setErrorMsg(t('dashboard.errUserUpdate'));
    }
  };

  const handleSyncPlatformStats = async () => {
    if (!isAdmin) return;
    setSyncingStats(true);
    try {
      const summary = {
        totalRequests: adminRequests.length,
        fulfilledRequests: adminRequests.filter((r) => r.status === 'Completed').length,
        activeDonors: adminDonors.filter((d) => d.isAvailable).length,
        verifiedHospitals: adminHospitals.filter((h) => h.verificationStatus === 'verified').length,
        connectedBloodBanks: adminBanks.filter((b) => b.verificationStatus === 'verified').length,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'platformStats', 'summary'), summary);
      onStatsUpdated?.();
      setFeedback(t('dashboard.feedbackStatsSynced'));
    } catch {
      setErrorMsg(t('dashboard.errStatsSync'));
    } finally {
      setSyncingStats(false);
    }
  };

  const handleSeedSampleNetwork = async () => {
    if (!isAdmin || !firebaseUser) return;
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      const samples = [
        {
          id: 'sample_hosp_dvg_1',
          name: 'Chigateri District Hospital (Sample Demo)',
          bloodBankName: 'District Blood Centre Davanagere',
          address: 'PB Road, Vidyanagar, Davanagere, Karnataka 577004',
          city: 'Davanagere',
          phone: '+91 8192 230001',
          lat: 14.4644,
          lng: 75.9218,
          groups: ['O+', 'O-', 'A+', 'B+', 'AB+'] as BloodGroup[],
        },
        {
          id: 'sample_hosp_dvg_2',
          name: 'SS Institute of Medical Sciences (Sample Demo)',
          bloodBankName: 'SSIMS Transfusion & Blood Bank',
          address: 'NH-4 Bypass Road, Jnanashankara, Davanagere, Karnataka 577005',
          city: 'Davanagere',
          phone: '+91 8192 266301',
          lat: 14.4426,
          lng: 75.9016,
          groups: ['O+', 'A+', 'A-', 'B+', 'B-'] as BloodGroup[],
        },
      ];

      samples.forEach((s) => {
        batch.set(doc(db, 'hospitals', s.id), {
          id: s.id,
          ownerUid: firebaseUser.uid,
          name: s.name,
          bloodBankName: s.bloodBankName,
          address: s.address,
          city: s.city,
          phone: s.phone,
          lat: s.lat,
          lng: s.lng,
          operatingHours: '24 Hours Emergency',
          availableBloodGroups: s.groups,
          licenseNumber: 'DEMO-KA-2026',
          verificationStatus: 'verified',
          isSampleData: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'bloodBanks', `bank_${s.id}`), {
          id: `bank_${s.id}`,
          ownerUid: firebaseUser.uid,
          hospitalId: s.id,
          name: s.bloodBankName,
          address: s.address,
          city: s.city,
          phone: s.phone,
          lat: s.lat,
          lng: s.lng,
          operatingHours: '24 Hours Emergency',
          availableBloodGroups: s.groups,
          unitsConfirmed: true,
          verificationStatus: 'verified',
          isSampleData: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();
      await loadAdminData();
      setFeedback(t('dashboard.feedbackSeeded'));
    } catch {
      setErrorMsg(t('dashboard.errSeed'));
    }
  };

  const handleClearSampleNetwork = async () => {
    if (!isAdmin) return;
    try {
      const sampleIds = ['sample_hosp_dvg_1', 'sample_hosp_dvg_2'];
      await Promise.all([
        ...sampleIds.map((id) => deleteDoc(doc(db, 'hospitals', id))),
        ...sampleIds.map((id) => deleteDoc(doc(db, 'bloodBanks', `bank_${id}`))),
      ]);
      await loadAdminData();
      setFeedback(t('dashboard.feedbackCleared'));
    } catch {
      setErrorMsg(t('dashboard.errClear'));
    }
  };

  const compatibleNearbyRequests = useMemo(() => {
    return nearbyRequests
      .filter((r) => {
        if (r.status === 'Completed' || r.status === 'Cancelled') return false;
        if (!donorProfile) return true;
        return isCompatibleDonor(donorProfile.bloodGroup, r.requiredBloodGroup);
      })
      .map((r) => ({
        ...r,
        distanceKm:
          location && typeof r.lat === 'number' && typeof r.lng === 'number'
            ? calculateDistanceKm(location.lat, location.lng, r.lat, r.lng)
            : null,
      }))
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return 0;
      });
  }, [nearbyRequests, donorProfile, location]);

  const bloodGroupDistribution = useMemo(() => {
    const counts: Record<BloodGroup, number> = {
      'O-': 0,
      'O+': 0,
      'A-': 0,
      'A+': 0,
      'B-': 0,
      'B+': 0,
      'AB-': 0,
      'AB+': 0,
    };
    adminRequests.forEach((r) => {
      if (counts[r.requiredBloodGroup] !== undefined) counts[r.requiredBloodGroup] += 1;
    });
    const max = Math.max(1, ...Object.values(counts));
    return { counts, max };
  }, [adminRequests]);

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]';

  if (!firebaseUser) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-4">
          <h1 className="font-display text-xl font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('dashboard.signInTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-[#525860] dark:text-[#A3ABB4] leading-relaxed">
            {t('dashboard.signInDesc')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth')}
            className="px-5 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
          >
            {t('dashboard.signInBtn')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Account Summary Header */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#252525] dark:text-[#ECEEF0]">
              {profile?.fullName || firebaseUser.email}
            </h1>
            <span className="text-[#525860] dark:text-[#A3ABB4]">·</span>
            <span className="font-semibold text-[#7A1F2B] dark:text-[#E598A3] capitalize">
              {isAdmin ? t('role.admin') : t(`role.${profile?.role || 'patient'}`)}
            </span>
            <span className="text-[#525860] dark:text-[#A3ABB4]">·</span>
            {firebaseUser.emailVerified ? (
              <span className="font-semibold text-[#1F5F3B] dark:text-[#7AD19D]">
                {t('dashboard.verifiedEmail')}
              </span>
            ) : (
              <span className="font-semibold text-[#7A4F0B] dark:text-[#E8C47A]">
                {t('dashboard.unverifiedEmail')}
              </span>
            )}
          </div>
          <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
            {t('dashboard.bloodGroupPrefix')}{' '}
            <span className="font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3]">
              {donorProfile?.bloodGroup || profile?.bloodGroup || t('common.unknown')}
            </span>{' '}
            · {t('dashboard.cityPrefix')} {profile?.city || t('common.notSet')} ·{' '}
            {t('dashboard.emailPrefix')} {firebaseUser.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!donorProfile && (
            <button
              type="button"
              onClick={() => onNavigate('donor-register')}
              className="px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
            >
              {t('dashboard.registerDonorBtn')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] cursor-pointer"
          >
            {t('common.signOut')}
          </button>
        </div>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] flex items-center overflow-x-auto divide-x divide-[#D9DDE1] dark:divide-[#343A42]">
        {(
          [
            { id: 'overview', label: t('dashboard.tabOverview') },
            { id: 'donor', label: t('dashboard.tabDonor') },
            { id: 'hospital', label: t('dashboard.tabHospital') },
            {
              id: 'notifications',
              label: `${t('dashboard.tabNotifications')}${unreadCount > 0 ? ` (${unreadCount})` : ''}`,
            },
            { id: 'settings', label: t('dashboard.tabSettings') },
            ...(isAdmin ? [{ id: 'admin' as const, label: t('dashboard.tabAdmin') }] : []),
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#7A1F2B] text-white'
                  : 'bg-white dark:bg-[#1B1E23] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] dark:hover:bg-[#24282F]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] px-4 py-3 text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] px-4 py-3 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: User Overview */}
      {tab === 'overview' && (
        <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
          <div className="px-5 py-3.5 border-b border-[#D9DDE1] dark:border-[#343A42] flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
              {t('dashboard.yourRequestsTitle', { count: myRequests.length })}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('emergency-request', { emergencyTab: 'submit' })}
              className="px-3.5 py-1.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
            >
              {t('dashboard.newRequestBtn')}
            </button>
          </div>

          {myRequests.length === 0 ? (
            <div className="p-6 space-y-1">
              <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.noRequestsTitle')}
              </p>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('dashboard.noRequestsDesc')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42]">
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colCode')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colGroup')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colHospitalCity')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colUrgency')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Matched Donors
                    </th>
                    <th className="py-2.5 px-4 font-semibold">{t('dashboard.colStatus')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {myRequests.map((req) => (
                    <tr
                      key={req.id}
                      className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                    >
                      <td className="py-2.5 px-4 font-mono font-bold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {req.requestCode}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {req.requiredBloodGroup} ({req.requiredUnits})
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {req.hospitalName}, {req.city}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {t(`urgency.${req.urgency}`)}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {req.matchedDonorCount ?? 0}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
                        {t(`status.${req.status}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Donor Console */}
      {tab === 'donor' && (
        <div className="space-y-6">
          {!donorProfile ? (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-3">
              <h2 className="text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.completeDonorTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] max-w-2xl">
                {t('dashboard.completeDonorDesc')}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('donor-register')}
                className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
              >
                {t('dashboard.becomeDonorBtn')}
              </button>
            </div>
          ) : (
            <>
              <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                    {t('dashboard.donorAvailStatus')}
                  </div>
                  <h2 className="font-display text-lg font-bold text-[#252525] dark:text-[#ECEEF0]">
                    {donorProfile.displayLabel} ·{' '}
                    {t('dashboard.groupPrefix', { bg: donorProfile.bloodGroup })}
                  </h2>
                  <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                    {t('dashboard.totalDonationsPrefix', { city: donorProfile.city })}{' '}
                    <span className="font-mono font-bold text-[#252525] dark:text-[#ECEEF0] tabular-nums">
                      {donorProfile.totalDonations || 0}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={togglingAvail}
                  onClick={() => void handleToggleDonorAvailability()}
                  className={`px-4 py-2 rounded-[3px] text-xs font-semibold border cursor-pointer min-h-[38px] ${
                    donorProfile.isAvailable
                      ? 'bg-[#1F5F3B] text-white border-[#1F5F3B]'
                      : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] border-[#D9DDE1] dark:border-[#343A42]'
                  }`}
                >
                  {togglingAvail
                    ? t('common.saving')
                    : donorProfile.isAvailable
                      ? t('dashboard.currentlyAvailable')
                      : t('dashboard.currentlyPaused')}
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Compatible Active Requests Table */}
                <div className="lg:col-span-7 bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
                  <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-3">
                    <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                      {t('dashboard.compatibleRequestsTitle', {
                        count: compatibleNearbyRequests.length,
                      })}
                    </h3>
                  </div>
                  {compatibleNearbyRequests.length === 0 ? (
                    <div className="p-5 text-xs text-[#525860] dark:text-[#A3ABB4]">
                      {t('dashboard.noCompatibleRequests', { bg: donorProfile.bloodGroup })}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[#D9DDE1] dark:border-[#343A42] bg-[#F8F9FA] dark:bg-[#20242A]">
                            <th className="py-2 px-3 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                              Group & Units
                            </th>
                            <th className="py-2 px-3 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                              Hospital & City
                            </th>
                            <th className="py-2 px-3 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                              Status
                            </th>
                            <th className="py-2 px-3 font-semibold">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                          {compatibleNearbyRequests.map((req) => (
                            <tr
                              key={req.id}
                              className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                            >
                              <td className="py-2.5 px-3 font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                                {req.requiredBloodGroup} ({req.requiredUnits})
                                <div className="text-[11px] font-sans font-normal text-[#525860] dark:text-[#A3ABB4]">
                                  {t(`urgency.${req.urgency}`)}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 border-r border-[#D9DDE1] dark:border-[#343A42]">
                                <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                                  {req.hospitalName}
                                </div>
                                <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                                  {req.city}
                                  {req.distanceKm !== null
                                    ? ` · ${t('common.awayKm', { km: req.distanceKm.toFixed(1) })}`
                                    : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                                {t(`status.${req.status}`)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {req.requesterUid !== firebaseUser.uid &&
                                (req.status === 'Pending' || req.status === 'Matching') ? (
                                  <button
                                    type="button"
                                    disabled={respondingReqId === req.id}
                                    onClick={() => void handleRespondToRequest(req)}
                                    className="px-3 py-1.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                                  >
                                    {respondingReqId === req.id
                                      ? t('dashboard.sendingBtn')
                                      : t('dashboard.respondDonorBtn')}
                                  </button>
                                ) : (
                                  <span className="text-[#525860] dark:text-[#A3ABB4]">—</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Log Donation Form & Donation History Table */}
                <div className="lg:col-span-5 space-y-5">
                  <form
                    onSubmit={handleLogDonation}
                    className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden"
                  >
                    <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-2.5">
                      <h3 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                        {t('dashboard.logDonationTitle')}
                      </h3>
                    </div>
                    <div className="p-4 space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1">
                          Hospital / Blood Center
                        </label>
                        <input
                          type="text"
                          required
                          value={donHospital}
                          onChange={(e) => setDonHospital(e.target.value)}
                          placeholder={t('dashboard.hospitalBankPlaceholder')}
                          className={inputClass}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1">
                            City
                          </label>
                          <input
                            type="text"
                            required
                            value={donCity}
                            onChange={(e) => setDonCity(e.target.value)}
                            placeholder={donorProfile.city}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1">
                            Date
                          </label>
                          <input
                            type="date"
                            required
                            value={donDate}
                            onChange={(e) => setDonDate(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1">
                            Units
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={5}
                            required
                            value={donUnits}
                            onChange={(e) => setDonUnits(Number(e.target.value))}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={loggingDonation}
                        className="w-full py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {loggingDonation ? t('common.saving') : t('dashboard.addHistoryBtn')}
                      </button>
                    </div>
                  </form>

                  <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
                    <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-2.5">
                      <h3 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                        {t('dashboard.pastDonationsTitle', { count: donationHistory.length })}
                      </h3>
                    </div>
                    {donationHistory.length === 0 ? (
                      <p className="p-4 text-xs text-[#525860] dark:text-[#A3ABB4]">
                        {t('dashboard.noDonationsYet')}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-[#D9DDE1] dark:border-[#343A42] bg-[#F8F9FA] dark:bg-[#20242A]">
                              <th className="py-2 px-3 font-semibold">Date</th>
                              <th className="py-2 px-3 font-semibold">Hospital / City</th>
                              <th className="py-2 px-3 font-semibold">Units</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                            {donationHistory.map((item) => (
                              <tr key={item.id}>
                                <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                                  {item.donationDate}
                                </td>
                                <td className="py-2 px-3">
                                  {item.hospitalName}, {item.city}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                                  {item.units} ({item.bloodGroup})
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: Hospital / Blood Bank Console */}
      {tab === 'hospital' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.registeredFacilitiesTitle', { count: ownedHospitals.length })}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('dashboard.registeredFacilitiesSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hospitals', { hospitalTab: 'register' })}
              className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
            >
              {t('dashboard.registerNewFacilityBtn')}
            </button>
          </div>

          <HospitalInventoryManager
            onNavigateToRegister={() => onNavigate('hospitals', { hospitalTab: 'register' })}
            onNavigateToAuth={() => onNavigate('auth')}
            onInventorySaved={() => void loadPersonalData()}
          />

          {myVerifications.length > 0 && (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
              <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-2.5">
                <h3 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('dashboard.verificationHistory')}
                </h3>
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {myVerifications.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 px-4 text-[#252525] dark:text-[#ECEEF0]">
                        {t('dashboard.verificationEntry', {
                          name: v.organizationName,
                          license: v.licenseNumber,
                        })}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold capitalize">
                        {t(`verificationStatus.${v.status}`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Notifications */}
      {tab === 'notifications' && (
        <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
          {notifications.length === 0 ? (
            <div className="p-6 text-xs text-[#525860] dark:text-[#A3ABB4]">
              {t('dashboard.noNotifications')}
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  !n.read ? 'bg-[#FDF2F4] dark:bg-[#2C161A]' : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                    {n.title}
                  </div>
                  <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed">
                    {n.message}
                  </p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(n.id)}
                    className="px-3 py-1.5 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] shrink-0 self-start cursor-pointer"
                  >
                    {t('dashboard.markRead')}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 5: Profile, Appearance, Language & Location Preferences */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden"
          >
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.settingsTitle')}
              </h2>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('dashboard.fullNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('dashboard.phoneLabel')}
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('dashboard.bloodGroupLabel')}
                  </label>
                  <select
                    value={editBloodGroup}
                    onChange={(e) => setEditBloodGroup(e.target.value as BloodGroup | 'Unknown')}
                    className={`${inputClass} font-mono font-semibold`}
                  >
                    <option value="Unknown">{t('common.unknown')}</option>
                    {ALL_BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('dashboard.preferredCityLabel')}
                  </label>
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                <button
                  type="button"
                  onClick={() => void requestLiveGPS()}
                  className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] cursor-pointer"
                >
                  {location ? t('dashboard.refreshGps') : t('dashboard.detectGps')}
                </button>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingSettings ? t('common.saving') : t('dashboard.savePrefsBtn')}
                </button>
              </div>
            </div>
          </form>

          <div className="lg:col-span-5 space-y-5">
            {/* Appearance Theme */}
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('theme.appearanceTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('theme.appearanceDesc')}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: 'light', label: t('theme.light') },
                    { value: 'dark', label: t('theme.dark') },
                    { value: 'system', label: t('theme.system') },
                  ] as const
                ).map((opt) => {
                  const active = themePreference === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelectThemeInSettings(opt.value)}
                      className={`px-2.5 py-2 rounded-[3px] border text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-[#7A1F2B] text-white border-[#7A1F2B]'
                          : 'bg-white dark:bg-[#121417] border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Interface Language */}
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('lang.languageTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('lang.languageDesc')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = currentLang === lang.code;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => handleSelectLanguageInSettings(lang.code)}
                      className={`px-3 py-2 rounded-[3px] border text-xs font-semibold flex items-center justify-between cursor-pointer ${
                        active
                          ? 'bg-[#7A1F2B] text-white border-[#7A1F2B]'
                          : 'bg-white dark:bg-[#121417] border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]'
                      }`}
                    >
                      <span>{lang.nativeLabel}</span>
                      <span className="text-[10px] opacity-80">{lang.englishName}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Email Verification */}
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.emailVerificationTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed">
                {t('dashboard.emailVerificationDesc')}
              </p>
              {firebaseUser.emailVerified ? (
                <div className="text-xs font-semibold text-[#1F5F3B] dark:text-[#7AD19D]">
                  {t('dashboard.emailIsVerified')}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void resendVerificationEmail().then(() =>
                        setFeedback(t('dashboard.verifSentFeedback'))
                      )
                    }
                    className="px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('dashboard.sendVerifEmail')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshAuthUser()}
                    className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] cursor-pointer"
                  >
                    {t('dashboard.checkVerifStatus')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Admin Analytics & Operations */}
      {tab === 'admin' && isAdmin && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.adminTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('dashboard.adminSubtitle')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadAdminData()}
                disabled={adminLoading}
                className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] cursor-pointer"
              >
                {adminLoading ? t('common.loading') : t('dashboard.refreshData')}
              </button>
              <button
                type="button"
                onClick={() => void handleSyncPlatformStats()}
                disabled={syncingStats}
                className="px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
              >
                {syncingStats ? t('dashboard.syncing') : t('dashboard.syncImpactStats')}
              </button>
              <button
                type="button"
                onClick={() => void handleSeedSampleNetwork()}
                className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] cursor-pointer"
              >
                {t('dashboard.loadSampleNetwork')}
              </button>
              {adminHospitals.some((h) => h.isSampleData) && (
                <button
                  type="button"
                  onClick={() => void handleClearSampleNetwork()}
                  className="px-3.5 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#7A1F2B] dark:text-[#F0A8B3] text-xs font-semibold cursor-pointer"
                >
                  {t('dashboard.clearSampleData')}
                </button>
              )}
            </div>
          </div>

          {/* Clean Rectangular Statistic Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#1B1E23] divide-y sm:divide-y-0 sm:divide-x divide-[#D9DDE1] dark:divide-[#343A42]">
            {[
              { label: t('dashboard.kpiUsers'), value: adminUsers.length },
              {
                label: t('dashboard.kpiActiveDonors'),
                value: `${adminDonors.filter((d) => d.isAvailable).length} / ${adminDonors.length}`,
              },
              { label: t('dashboard.kpiTotalRequests'), value: adminRequests.length },
              {
                label: t('dashboard.kpiCompletedRequests'),
                value: adminRequests.filter((r) => r.status === 'Completed').length,
              },
              {
                label: t('dashboard.kpiPendingActive'),
                value: adminRequests.filter(
                  (r) => r.status !== 'Completed' && r.status !== 'Cancelled'
                ).length,
              },
              {
                label: t('dashboard.kpiVerifiedHospitals'),
                value: adminHospitals.filter((h) => h.verificationStatus === 'verified').length,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="p-4">
                <div className="font-mono text-xl font-bold text-[#7A1F2B] dark:text-[#E598A3] tabular-nums">
                  {kpi.value}
                </div>
                <div className="mt-1 text-xs text-[#525860] dark:text-[#A3ABB4]">{kpi.label}</div>
              </div>
            ))}
          </div>

          {/* Static Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 space-y-4">
              <div className="border-b border-[#EBEEF0] dark:border-[#2C313A] pb-2">
                <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('dashboard.chartTitle')}
                </h3>
                <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                  {t('dashboard.chartSubtitle', { count: adminRequests.length })}
                </p>
              </div>
              <svg
                viewBox="0 0 400 175"
                className="w-full h-44"
                role="img"
                aria-label={t('dashboard.chartTitle')}
              >
                {ALL_BLOOD_GROUPS.map((bg, idx) => {
                  const count = bloodGroupDistribution.counts[bg];
                  const barHeight = Math.round((count / bloodGroupDistribution.max) * 110);
                  const x = 18 + idx * 47;
                  const y = 135 - barHeight;
                  return (
                    <g key={bg}>
                      <rect
                        x={x}
                        y={Math.max(20, y)}
                        width={28}
                        height={Math.max(4, barHeight)}
                        rx={0}
                        className={
                          count > 0
                            ? 'fill-[#7A1F2B] dark:fill-[#B23B4B]'
                            : 'fill-[#D9DDE1] dark:fill-[#343A42]'
                        }
                      />
                      <text
                        x={x + 14}
                        y={Math.max(14, y - 6)}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="700"
                        className="fill-[#252525] dark:fill-[#ECEEF0]"
                      >
                        {count}
                      </text>
                      <text
                        x={x + 14}
                        y={156}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="600"
                        className="fill-[#525860] dark:fill-[#A3ABB4]"
                      >
                        {bg}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 space-y-3">
              <div className="border-b border-[#EBEEF0] dark:border-[#2C313A] pb-2">
                <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('dashboard.pipelineTitle')}
                </h3>
                <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                  {t('dashboard.pipelineSubtitle', {
                    banks: adminBanks.length,
                    pending: adminVerifications.filter((v) => v.status === 'pending').length,
                  })}
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                {ALL_STATUSES.map((st) => {
                  const count = adminRequests.filter((r) => r.status === st).length;
                  const pct =
                    adminRequests.length > 0 ? Math.round((count / adminRequests.length) * 100) : 0;
                  return (
                    <div key={st} className="space-y-1">
                      <div className="flex justify-between text-xs text-[#252525] dark:text-[#ECEEF0]">
                        <span>{t(`status.${st}`)}</span>
                        <span className="font-mono tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-[#EBEEF0] dark:bg-[#24282F]">
                        <div className="h-full bg-[#7A1F2B]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hospital Verification Queue Table */}
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
              <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.verifQueueTitle', { count: adminVerifications.length })}
              </h3>
            </div>
            {adminVerifications.length === 0 ? (
              <p className="p-5 text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('dashboard.noVerifRequests')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D9DDE1] dark:border-[#343A42] bg-[#F8F9FA] dark:bg-[#20242A]">
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        Organization
                      </th>
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        License Number
                      </th>
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        Status
                      </th>
                      <th className="py-2.5 px-4 font-semibold">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                    {adminVerifications.map((ver) => (
                      <tr
                        key={ver.id}
                        className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                      >
                        <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                            {ver.organizationName}
                          </div>
                          {ver.documentNotes && (
                            <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                              {ver.documentNotes}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {ver.licenseNumber}
                        </td>
                        <td className="py-2.5 px-4 font-semibold capitalize border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {t(`verificationStatus.${ver.status}`)}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {ver.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleVerificationDecision(ver, 'approved')}
                                className="px-3 py-1 rounded-[3px] bg-[#1F5F3B] text-white text-xs font-semibold cursor-pointer"
                              >
                                {t('dashboard.approveVerify')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleVerificationDecision(ver, 'rejected')}
                                className="px-3 py-1 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#7A1F2B] dark:text-[#F0A8B3] text-xs font-semibold cursor-pointer"
                              >
                                {t('dashboard.reject')}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[#525860] dark:text-[#A3ABB4]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Emergency Request Management Table */}
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
              <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.reqMgmtTitle', { count: adminRequests.length })}
              </h3>
            </div>
            {adminRequests.length === 0 ? (
              <p className="p-5 text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('dashboard.noDbRequests')}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#D9DDE1] dark:border-[#343A42] bg-[#F8F9FA] dark:bg-[#20242A]">
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {t('dashboard.colCode')}
                      </th>
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {t('dashboard.colGroup')}
                      </th>
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {t('dashboard.colHospitalCity')}
                      </th>
                      <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {t('dashboard.colUrgency')}
                      </th>
                      <th className="py-2.5 px-4 font-semibold">{t('dashboard.colStatus')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                    {adminRequests.map((req) => (
                      <tr
                        key={req.id}
                        className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                      >
                        <td className="py-2.5 px-4 font-mono font-bold border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {req.requestCode}
                        </td>
                        <td className="py-2.5 px-4 font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {req.requiredBloodGroup} ({req.requiredUnits})
                        </td>
                        <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {req.hospitalName}, {req.city}
                        </td>
                        <td className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {t(`urgency.${req.urgency}`)}
                        </td>
                        <td className="py-2.5 px-4">
                          <select
                            value={req.status}
                            onChange={(e) =>
                              void handleAdminRequestStatus(req.id, e.target.value as RequestStatus)
                            }
                            className="rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-2 py-1 text-xs font-semibold text-[#252525] dark:text-[#ECEEF0]"
                          >
                            {ALL_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {t(`status.${st}`)}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Registered Users Table */}
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
              <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('dashboard.usersTableTitle', { count: adminUsers.length })}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#D9DDE1] dark:border-[#343A42] bg-[#F8F9FA] dark:bg-[#20242A]">
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colName')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colEmail')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colRole')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('dashboard.colBloodGroup')}
                    </th>
                    <th className="py-2.5 px-4 font-semibold">{t('dashboard.colVerification')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {adminUsers.map((u) => (
                    <tr
                      key={u.uid}
                      className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                    >
                      <td className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {u.fullName}
                      </td>
                      <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {u.email}
                      </td>
                      <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            void handleAdminUserUpdate(u.uid, { role: e.target.value as UserRole })
                          }
                          className="rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-2 py-1 text-xs text-[#252525] dark:text-[#ECEEF0] capitalize"
                        >
                          <option value="patient">{t('role.patient')}</option>
                          <option value="donor">{t('role.donor')}</option>
                          <option value="hospital">{t('role.hospital')}</option>
                          <option value="admin">{t('role.admin')}</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-4 font-mono border-r border-[#D9DDE1] dark:border-[#343A42]">
                        {u.bloodGroup}
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => void handleAdminUserUpdate(u.uid, { verified: !u.verified })}
                          className={`px-2.5 py-1 rounded-[3px] border text-xs font-semibold cursor-pointer ${
                            u.verified
                              ? 'bg-[#EDF5F0] dark:bg-[#16291F] border-[#BBD6C6] dark:border-[#2A4D3B] text-[#1F5F3B] dark:text-[#7AD19D]'
                              : 'bg-white dark:bg-[#24282F] border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]'
                          }`}
                        >
                          {u.verified ? t('dashboard.verifiedBadge') : t('dashboard.verifyUserBtn')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
