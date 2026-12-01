import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useLocation } from '../context/LocationContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  BloodBankRecord,
  BloodGroup,
  BloodRequestRecord,
  DonorRecord,
  PageRoute,
  RequestStatus,
  UrgencyLevel,
} from '../types/raktasetu.ts';
import { ALL_BLOOD_GROUPS, getCompatibleDonorGroups } from '../utils/bloodCompatibility.ts';

interface EmergencyRequestPageProps {
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
  initialBloodGroup?: BloodGroup;
  initialCity?: string;
  initialTab?: 'submit' | 'track';
}

const TRACKING_STEPS: RequestStatus[] = [
  'Pending',
  'Matching',
  'Donor Found',
  'Blood Arranged',
  'Completed',
];

function deriveInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'Patient';
  if (parts.length === 1) return `${parts[0][0].toUpperCase()}.`;
  return parts
    .slice(0, 3)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(' ');
}

export const EmergencyRequestPage: React.FC<EmergencyRequestPageProps> = ({
  onNavigate,
  initialBloodGroup,
  initialCity,
  initialTab,
}) => {
  const { t } = useTranslation();
  const { firebaseUser, profile } = useAuth();
  const { location, nearbyPlaces, requestLiveGPS } = useLocation();

  const [activeTab, setActiveTab] = useState<'submit' | 'track'>(initialTab || 'submit');

  const [patientFullName, setPatientFullName] = useState('');
  const [requiredBloodGroup, setRequiredBloodGroup] = useState<BloodGroup>(
    initialBloodGroup || 'O+'
  );
  const [hospitalName, setHospitalName] = useState('');
  const [hospitalLocation, setHospitalLocation] = useState('');
  const [city, setCity] = useState(initialCity || '');
  const [requiredUnits, setRequiredUnits] = useState(2);
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [urgency, setUrgency] = useState<UrgencyLevel>('Critical');
  const [requiredDateTime, setRequiredDateTime] = useState(() => {
    const dt = new Date(Date.now() + 2 * 3600 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<BloodRequestRecord | null>(null);

  const [trackingQuery, setTrackingQuery] = useState('');
  const [myRequests, setMyRequests] = useState<BloodRequestRecord[]>([]);
  const [activeBoardRequests, setActiveBoardRequests] = useState<BloodRequestRecord[]>([]);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (initialBloodGroup) setRequiredBloodGroup(initialBloodGroup);
  }, [initialBloodGroup]);

  useEffect(() => {
    if (initialCity !== undefined) setCity(initialCity);
  }, [initialCity]);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!profile) return;
    setContactPhone((prev) => prev || profile.phone || '');
    setContactEmail((prev) => prev || profile.email || '');
    setCity((prev) => prev || profile.city || '');
  }, [profile]);

  useEffect(() => {
    if (!firebaseUser) {
      setMyRequests([]);
      setActiveBoardRequests([]);
      return;
    }

    const myQ = query(
      collection(db, 'bloodRequests'),
      where('requesterUid', '==', firebaseUser.uid)
    );
    const unsubMy = onSnapshot(
      myQ,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as BloodRequestRecord)
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setMyRequests(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'bloodRequests/mine');
        } catch {
          // Non-fatal listener error logged by handleFirestoreError
        }
      }
    );

    const activeQ = query(
      collection(db, 'bloodRequests'),
      where('status', 'in', ['Pending', 'Matching', 'Donor Found', 'Blood Arranged', 'Completed'])
    );
    const unsubActive = onSnapshot(
      activeQ,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as BloodRequestRecord)
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0;
            return tb - ta;
          });
        setActiveBoardRequests(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'bloodRequests/active');
        } catch {
          // Non-fatal listener error logged by handleFirestoreError
        }
      }
    );

    return () => {
      unsubMy();
      unsubActive();
    };
  }, [firebaseUser]);

  const handleSelectNearbyHospital = (placeId: string) => {
    const found = nearbyPlaces.find((p) => p.placeId === placeId);
    if (!found) return;
    setHospitalName(found.name);
    setHospitalLocation(found.address);
    if (!city && location?.label) {
      setCity(location.label.split(',')[0].trim());
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!firebaseUser) {
      setSubmitError(t('emergency.errSignInFirst'));
      return;
    }
    if (!firebaseUser.emailVerified) {
      setSubmitError(t('emergency.errVerifyEmail'));
      return;
    }

    setSubmitting(true);
    try {
      const [donorSnap, bankSnap] = await Promise.all([
        getDocs(query(collection(db, 'donors'), where('isAvailable', '==', true))),
        getDocs(query(collection(db, 'bloodBanks'), where('verificationStatus', '==', 'verified'))),
      ]);

      const donors = donorSnap.docs.map((d) => d.data() as DonorRecord);
      const banks = bankSnap.docs.map((d) => d.data() as BloodBankRecord);

      let matchedDonors: { uid: string; displayLabel: string; bloodGroup: string }[] = [];
      let matchedBankCount = 0;

      try {
        const matchRes = await fetch('/api/match-blood', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requiredBloodGroup,
            userLat: location?.lat,
            userLng: location?.lng,
            radiusKm: 35,
            donors,
            banks,
          }),
        });
        if (matchRes.ok) {
          const matchData = await matchRes.json();
          matchedDonors = Array.isArray(matchData.matchedDonors) ? matchData.matchedDonors : [];
          matchedBankCount = Array.isArray(matchData.matchedBanks)
            ? matchData.matchedBanks.length
            : 0;
        }
      } catch {
        const compatible = getCompatibleDonorGroups(requiredBloodGroup);
        matchedDonors = donors.filter((d) => compatible.includes(d.bloodGroup));
        matchedBankCount = banks.filter(
          (b) =>
            !b.availableBloodGroups?.length ||
            b.availableBloodGroups.some((g) => compatible.includes(g))
        ).length;
      }

      const id = `req_${Date.now()}`;
      const requestCode = `RS-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${String(
        Date.now()
      ).slice(-4)}`;
      const initialStatus: RequestStatus =
        matchedDonors.length > 0 || matchedBankCount > 0 ? 'Matching' : 'Pending';

      const publicRequest: BloodRequestRecord = {
        id,
        requestCode,
        requesterUid: firebaseUser.uid,
        patientInitials: deriveInitials(patientFullName),
        requiredBloodGroup,
        hospitalName: hospitalName.trim(),
        hospitalLocation: hospitalLocation.trim(),
        city: city.trim(),
        ...(location ? { lat: location.lat, lng: location.lng } : {}),
        requiredUnits: Math.min(Math.max(Number(requiredUnits) || 1, 1), 20),
        urgency,
        requiredDateTime,
        status: initialStatus,
        matchedDonorCount: matchedDonors.length,
        matchedBankCount,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'bloodRequests', id), {
        ...publicRequest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'bloodRequests', id, 'private', 'contact'), {
        patientFullName: patientFullName.trim(),
        contactPhone: contactPhone.trim(),
        ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        requesterUid: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });

      matchedDonors
        .filter((d) => d.uid && d.uid !== firebaseUser.uid)
        .slice(0, 10)
        .forEach((donor, idx) => {
          const notifId = `notif_${Date.now()}_${idx}_${donor.uid.slice(0, 6)}`;
          batch.set(doc(db, 'notifications', notifId), {
            id: notifId,
            recipientUid: donor.uid,
            senderUid: firebaseUser.uid,
            title: `${urgency} ${requiredBloodGroup} Request (${requestCode})`,
            message: `${requiredUnits} unit(s) needed at ${hospitalName.trim()}, ${city.trim()}. Open Donor Dashboard to respond safely.`,
            type: 'match_alert',
            relatedRequestId: id,
            read: false,
            createdAt: serverTimestamp(),
          });
        });

      await batch.commit();
      setSubmittedRequest(publicRequest);
      setTrackingQuery(requestCode);
      setActiveTab('track');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('emergency.errSubmitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (req: BloodRequestRecord, nextStatus: RequestStatus) => {
    setUpdatingId(req.id);
    try {
      await updateDoc(doc(db, 'bloodRequests', req.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (submittedRequest?.id === req.id) {
        setSubmittedRequest({ ...req, status: nextStatus });
      }
    } catch (err) {
      setSubmitError(t('emergency.errUpdateStatus'));
      try {
        handleFirestoreError(err, OperationType.UPDATE, `bloodRequests/${req.id}`);
      } catch {
        // Logged cleanly
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const trackedList = trackingQuery.trim()
    ? activeBoardRequests.filter((r) => {
        const needle = trackingQuery.trim().toLowerCase();
        return (
          (r.requestCode || '').toLowerCase().includes(needle) ||
          (r.hospitalName || '').toLowerCase().includes(needle) ||
          (r.city || '').toLowerCase().includes(needle)
        );
      })
    : myRequests;

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header & Tab Controls */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
            {t('emergency.eyebrow')}
          </p>
          <h1 className="font-display text-2xl font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('emergency.title')}
          </h1>
          <p className="text-xs sm:text-sm text-[#525860] dark:text-[#A3ABB4] max-w-3xl">
            {t('emergency.subtitle')}
          </p>
        </div>

        <div className="inline-flex border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] self-start shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('submit')}
            className={`px-4 py-2 text-xs font-semibold cursor-pointer ${
              activeTab === 'submit'
                ? 'bg-[#7A1F2B] text-white'
                : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
            }`}
          >
            {t('emergency.tabNew')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('track')}
            className={`px-4 py-2 text-xs font-semibold border-l border-[#D9DDE1] dark:border-[#343A42] cursor-pointer ${
              activeTab === 'track'
                ? 'bg-[#7A1F2B] text-white'
                : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
            }`}
          >
            {t('emergency.tabTrack', { count: myRequests.length })}
          </button>
        </div>
      </div>

      {/* Emergency Guidance Strip */}
      <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#7A4F0B] dark:text-[#E8C47A]">
        <span>{t('emergency.guidanceText')}</span>
        <button
          type="button"
          onClick={() => onNavigate('hospitals', { hospitalTab: 'gps' })}
          className="font-semibold text-[#7A1F2B] dark:text-[#E598A3] hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
        >
          {t('emergency.findNearestGps')}
        </button>
      </div>

      {activeTab === 'submit' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitRequest}
            className="lg:col-span-8 bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden"
          >
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                Blood Requisition Form
              </h2>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {!firebaseUser && (
                <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-[#7A4F0B] dark:text-[#E8C47A] leading-relaxed">
                    {t('emergency.signInBanner')}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('auth')}
                    className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {t('common.signIn')}
                  </button>
                </div>
              )}

              {firebaseUser && !firebaseUser.emailVerified && (
                <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-[#7A4F0B] dark:text-[#E8C47A]">
                    {t('emergency.verifyEmailBanner')}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('auth')}
                    className="px-4 py-2 rounded-[3px] bg-[#7A4F0B] text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {t('emergency.verifyEmailBtn')}
                  </button>
                </div>
              )}

              {submitError && (
                <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] px-4 py-3 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.patientNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={patientFullName}
                    onChange={(e) => setPatientFullName(e.target.value)}
                    placeholder={t('emergency.patientNamePlaceholder')}
                    className={inputClass}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                      {t('emergency.bloodGroupLabel')}
                    </label>
                    <select
                      value={requiredBloodGroup}
                      onChange={(e) => setRequiredBloodGroup(e.target.value as BloodGroup)}
                      className={`${inputClass} font-mono font-bold`}
                    >
                      {ALL_BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                      {t('emergency.unitsLabel')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={requiredUnits}
                      onChange={(e) => setRequiredUnits(Number(e.target.value))}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              {nearbyPlaces.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.quickFillLabel')}
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => handleSelectNearbyHospital(e.target.value)}
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t('emergency.quickFillPlaceholder')}
                    </option>
                    {nearbyPlaces.map((p) => (
                      <option key={p.placeId} value={p.placeId}>
                        {p.name} ({p.distanceKm.toFixed(1)} {t('common.km')})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.hospitalNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={hospitalName}
                    onChange={(e) => setHospitalName(e.target.value)}
                    placeholder={t('emergency.hospitalNamePlaceholder')}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.cityLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={t('emergency.cityPlaceholder')}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.wardLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={hospitalLocation}
                    onChange={(e) => setHospitalLocation(e.target.value)}
                    placeholder={t('emergency.wardPlaceholder')}
                    className={inputClass}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void requestLiveGPS()}
                  className="px-4 py-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] min-h-[38px] cursor-pointer whitespace-nowrap"
                >
                  {location ? t('emergency.gpsAttached') : t('emergency.attachGps')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.phoneLabel')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.emailLabel')}
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="coordinator@example.com"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.urgencyLabel')}
                  </label>
                  <div className="grid grid-cols-3 border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] divide-x divide-[#D9DDE1] dark:divide-[#343A42]">
                    {(['Critical', 'High', 'Normal'] as UrgencyLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setUrgency(lvl)}
                        className={`py-2 text-xs font-semibold cursor-pointer ${
                          urgency === lvl
                            ? 'bg-[#7A1F2B] text-white'
                            : 'bg-white dark:bg-[#121417] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
                        }`}
                      >
                        {t(`urgency.${lvl}`)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('emergency.dateTimeLabel')}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={requiredDateTime}
                    onChange={(e) => setRequiredDateTime(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('emergency.notesLabel')}
                </label>
                <textarea
                  rows={2}
                  maxLength={450}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t('emergency.notesPlaceholder')}
                  className={inputClass}
                />
              </div>

              <div className="pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                <button
                  type="submit"
                  disabled={submitting || !firebaseUser}
                  className="px-6 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-semibold border border-[#7A1F2B] disabled:opacity-50 cursor-pointer min-h-[40px]"
                >
                  {submitting ? t('emergency.submittingBtn') : t('emergency.submitBtn')}
                </button>
              </div>
            </div>
          </form>

          {/* Right Panel: Compatibility & Procedure Reference */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
              <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-2.5">
                <h2 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('emergency.compatibleForTitle', { bloodGroup: requiredBloodGroup })}
                </h2>
              </div>
              <div className="p-4 space-y-3">
                <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed">
                  {t('emergency.compatibleForDesc')}
                </p>
                <div className="font-mono text-sm font-bold text-[#7A1F2B] dark:text-[#E598A3] bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] px-3 py-2 rounded-[3px]">
                  {getCompatibleDonorGroups(requiredBloodGroup).join(' · ')}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
              <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-2.5">
                <h2 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('emergency.whatHappensTitle')}
                </h2>
              </div>
              <div className="p-4">
                <ol className="text-xs text-[#525860] dark:text-[#A3ABB4] space-y-2 list-decimal list-inside leading-relaxed">
                  <li>{t('emergency.step1')}</li>
                  <li>{t('emergency.step2')}</li>
                  <li>{t('emergency.step3')}</li>
                  <li>{t('emergency.step4')}</li>
                </ol>
              </div>
            </div>
          </aside>
        </div>
      ) : (
        /* Tracking Tab */
        <div className="space-y-5">
          {submittedRequest && (
            <div className="rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-bold text-[#1F5F3B] dark:text-[#7AD19D]">
                  {t('emergency.submittedBannerTitle')}{' '}
                  <span className="font-mono">{submittedRequest.requestCode}</span>
                </div>
                <p className="text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
                  {t('emergency.matchedSummary', {
                    donors: submittedRequest.matchedDonorCount ?? 0,
                    banks: submittedRequest.matchedBankCount ?? 0,
                  })}
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#1F5F3B] dark:text-[#7AD19D]">
                {t('emergency.statusLabel', {
                  status: t(`status.${submittedRequest.status}`),
                })}
              </span>
            </div>
          )}

          {/* Search by Request Code */}
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-4 flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
            <div className="flex-1">
              <label
                htmlFor="track-search"
                className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
              >
                Search Requisition Records
              </label>
              <input
                id="track-search"
                type="text"
                value={trackingQuery}
                onChange={(e) => setTrackingQuery(e.target.value)}
                placeholder={t('emergency.searchPlaceholder')}
                className={inputClass}
              />
            </div>
            {trackingQuery && (
              <button
                type="button"
                onClick={() => setTrackingQuery('')}
                className="px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] min-h-[38px] cursor-pointer"
              >
                {t('emergency.showMyRequests')}
              </button>
            )}
          </div>

          {!firebaseUser ? (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-3">
              <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
                {t('emergency.signInToTrack')}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('auth')}
                className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
              >
                {t('common.signIn')}
              </button>
            </div>
          ) : trackedList.length === 0 ? (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-1">
              <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
                {t('emergency.noMatchingRequests')}
              </p>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                {t('emergency.noMatchingDesc')}
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Request ID
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Blood Group & Units
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Hospital & Patient
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Urgency & Required By
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Status & Progress
                    </th>
                    <th className="py-2.5 px-4 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {trackedList.map((req) => {
                    const isOwner = req.requesterUid === firebaseUser.uid;
                    const currentStepIndex = TRACKING_STEPS.indexOf(req.status);
                    return (
                      <tr
                        key={req.id}
                        className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A] align-top"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                          {req.requestCode}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                          {req.requiredBloodGroup} ({req.requiredUnits} {t('common.units')})
                        </td>
                        <td className="py-3 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                            {req.hospitalName} ({req.city})
                          </div>
                          <div className="text-[#525860] dark:text-[#A3ABB4]">
                            {req.hospitalLocation} ·{' '}
                            {t('emergency.patientPrefix', { initials: req.patientInitials })}
                          </div>
                        </td>
                        <td className="py-3 px-4 border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                          <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                            {t(`urgency.${req.urgency}`)}
                          </div>
                          <div className="text-[#525860] dark:text-[#A3ABB4] font-mono tabular-nums">
                            {(req.requiredDateTime || 'ASAP').replace('T', ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          <div
                            className={`font-bold ${
                              req.status === 'Completed'
                                ? 'text-[#1F5F3B] dark:text-[#7AD19D]'
                                : req.status === 'Cancelled'
                                  ? 'text-[#525860] dark:text-[#A3ABB4]'
                                  : 'text-[#7A1F2B] dark:text-[#E598A3]'
                            }`}
                          >
                            {t(`status.${req.status}`)}
                          </div>
                          {req.status !== 'Cancelled' && (
                            <div className="mt-1 text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                              Step {Math.max(1, currentStepIndex + 1)} of {TRACKING_STEPS.length}
                            </div>
                          )}
                          <div className="mt-0.5 text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                            {t('emergency.matchedStats', {
                              donors: req.matchedDonorCount ?? 0,
                              banks: req.matchedBankCount ?? 0,
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {isOwner && req.status !== 'Completed' && req.status !== 'Cancelled' ? (
                            <div className="flex flex-col gap-1.5">
                              <button
                                type="button"
                                disabled={updatingId === req.id}
                                onClick={() => void handleUpdateStatus(req, 'Completed')}
                                className="px-3 py-1.5 rounded-[3px] bg-[#1F5F3B] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                {t('emergency.markCompleted')}
                              </button>
                              <button
                                type="button"
                                disabled={updatingId === req.id}
                                onClick={() => void handleUpdateStatus(req, 'Cancelled')}
                                className="px-3 py-1.5 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                {t('emergency.cancelRequest')}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[#525860] dark:text-[#A3ABB4]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
