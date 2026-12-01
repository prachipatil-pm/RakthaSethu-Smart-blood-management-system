import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useLocation } from '../context/LocationContext.tsx';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  BloodBankRecord,
  BloodGroup,
  BloodInventoryMap,
  DonorRecord,
  HospitalRecord,
  PageRoute,
} from '../types/raktasetu.ts';
import {
  ALL_BLOOD_GROUPS,
  AVAILABILITY_NOT_CONFIRMED_TEXT,
  BLOOD_COMPATIBILITY_DISCLAIMER,
  formatInventoryTimestamp,
  getCompatibleDonorGroups,
  getCompatibleInventoryMatches,
  getInventoryEntries,
  getTotalUnits,
} from '../utils/bloodCompatibility.ts';
import { buildGoogleMapsDirectionsUrl, calculateDistanceKm } from '../utils/geo.ts';

interface FindBloodPageProps {
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
  initialBloodGroup?: BloodGroup;
  initialCity?: string;
}

interface MatchedDonorItem extends DonorRecord {
  exactMatch: boolean;
  distanceKm: number | null;
}

interface MatchedFacilityItem {
  id: string;
  name: string;
  kind: 'Blood Bank' | 'Hospital';
  address: string;
  city: string;
  phone: string;
  lat: number;
  lng: number;
  operatingHours?: string;
  availableBloodGroups: BloodGroup[];
  bloodInventory?: BloodInventoryMap;
  inventoryEntries: { bloodGroup: BloodGroup; units: number }[];
  compatibleMatches: { bloodGroup: BloodGroup; units: number; isExact?: boolean }[];
  compatibleTotalUnits: number;
  lastUpdatedLabel: string | null;
  unitsConfirmed?: boolean;
  isSampleData?: boolean;
  distanceKm: number | null;
}

export const FindBloodPage: React.FC<FindBloodPageProps> = ({
  onNavigate,
  initialBloodGroup,
  initialCity,
}) => {
  const { t } = useTranslation();
  const { firebaseUser, profile } = useAuth();
  const { location, permissionState, nearbyPlaces, requestLiveGPS } = useLocation();

  const [bloodGroup, setBloodGroup] = useState<BloodGroup>(initialBloodGroup || 'O+');
  const [exactOnly, setExactOnly] = useState(false);
  const [cityFilter, setCityFilter] = useState(initialCity || '');
  const [maxRadiusKm, setMaxRadiusKm] = useState<number>(25);
  const [onlyAvailableDonors, setOnlyAvailableDonors] = useState(true);

  const [donors, setDonors] = useState<DonorRecord[]>([]);
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [bloodBanks, setBloodBanks] = useState<BloodBankRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [relayTarget, setRelayTarget] = useState<MatchedDonorItem | null>(null);
  const [relayHospital, setRelayHospital] = useState('');
  const [relayMessage, setRelayMessage] = useState('');
  const [sendingRelay, setSendingRelay] = useState(false);
  const [relayFeedback, setRelayFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (initialBloodGroup) setBloodGroup(initialBloodGroup);
  }, [initialBloodGroup]);

  useEffect(() => {
    if (initialCity !== undefined) setCityFilter(initialCity);
  }, [initialCity]);

  useEffect(() => {
    let active = true;

    async function loadDirectory() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [hospSnap, bankSnap] = await Promise.all([
          getDocs(
            query(collection(db, 'hospitals'), where('verificationStatus', '==', 'verified'))
          ),
          getDocs(
            query(collection(db, 'bloodBanks'), where('verificationStatus', '==', 'verified'))
          ),
        ]);

        if (!active) return;
        setHospitals(hospSnap.docs.map((d) => d.data() as HospitalRecord));
        setBloodBanks(bankSnap.docs.map((d) => d.data() as BloodBankRecord));

        if (firebaseUser) {
          const donorSnap = await getDocs(
            query(collection(db, 'donors'), where('isAvailable', '==', true))
          );
          if (!active) return;
          setDonors(donorSnap.docs.map((d) => d.data() as DonorRecord));
        } else {
          setDonors([]);
        }
      } catch (err) {
        if (!active) return;
        setErrorMsg(t('findBlood.errLoadDir'));
        try {
          handleFirestoreError(err, OperationType.LIST, 'find-blood');
        } catch {
          // Handled cleanly in UI banner
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDirectory();
    return () => {
      active = false;
    };
  }, [firebaseUser, t]);

  const compatibleGroups = useMemo(
    () => (exactOnly ? [bloodGroup] : getCompatibleDonorGroups(bloodGroup)),
    [bloodGroup, exactOnly]
  );

  const normalizedCity = cityFilter.trim().toLowerCase();

  const matchedDonors = useMemo<MatchedDonorItem[]>(() => {
    return donors
      .filter((d) => {
        if (onlyAvailableDonors && !d.isAvailable) return false;
        if (!compatibleGroups.includes(d.bloodGroup)) return false;
        if (normalizedCity && !(d.city || '').toLowerCase().includes(normalizedCity)) return false;
        return true;
      })
      .map((d) => {
        const distanceKm =
          location && typeof d.lat === 'number' && typeof d.lng === 'number'
            ? calculateDistanceKm(location.lat, location.lng, d.lat, d.lng)
            : null;
        return {
          ...d,
          exactMatch: d.bloodGroup === bloodGroup,
          distanceKm,
        };
      })
      .filter((d) => d.distanceKm === null || d.distanceKm <= maxRadiusKm)
      .sort((a, b) => {
        if (a.exactMatch !== b.exactMatch) return a.exactMatch ? -1 : 1;
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return 0;
      });
  }, [
    donors,
    onlyAvailableDonors,
    compatibleGroups,
    normalizedCity,
    location,
    bloodGroup,
    maxRadiusKm,
  ]);

  const matchedFacilities = useMemo<MatchedFacilityItem[]>(() => {
    const items: MatchedFacilityItem[] = [];
    const bankByHospitalId = new Map<string, BloodBankRecord>();
    bloodBanks.forEach((b) => {
      if (b.hospitalId) bankByHospitalId.set(b.hospitalId, b);
    });
    const coveredHospitalIds = new Set<string>();

    const evaluateInventory = (inv?: BloodInventoryMap) => {
      const inventoryEntries = getInventoryEntries(inv);
      const compatibleMatches = exactOnly
        ? inventoryEntries
            .filter((entry) => entry.bloodGroup === bloodGroup)
            .map((entry) => ({ ...entry, isExact: true }))
        : getCompatibleInventoryMatches(inv, bloodGroup);
      return {
        inventoryEntries,
        compatibleMatches,
        compatibleTotalUnits: getTotalUnits(compatibleMatches),
      };
    };

    hospitals.forEach((h) => {
      coveredHospitalIds.add(h.id);
      if (
        normalizedCity &&
        !`${h.city || ''} ${h.address || ''}`.toLowerCase().includes(normalizedCity)
      ) {
        return;
      }
      const linkedBank = bankByHospitalId.get(h.id);
      const mergedInventory = h.bloodInventory || linkedBank?.bloodInventory;
      const mergedUpdatedAt = h.inventoryUpdatedAt || linkedBank?.inventoryUpdatedAt;
      const groups = h.availableBloodGroups || linkedBank?.availableBloodGroups || [];
      const { inventoryEntries, compatibleMatches, compatibleTotalUnits } =
        evaluateInventory(mergedInventory);

      if (inventoryEntries.length > 0 && compatibleMatches.length === 0) {
        return;
      }
      if (
        inventoryEntries.length === 0 &&
        groups.length > 0 &&
        !groups.some((g) => compatibleGroups.includes(g))
      ) {
        return;
      }
      const distanceKm = location
        ? calculateDistanceKm(location.lat, location.lng, h.lat, h.lng)
        : null;
      if (distanceKm !== null && distanceKm > maxRadiusKm) return;

      items.push({
        id: h.id,
        name: h.bloodBankName ? `${h.name} · ${h.bloodBankName}` : h.name,
        kind: 'Hospital',
        address: h.address,
        city: h.city,
        phone: h.phone,
        lat: h.lat,
        lng: h.lng,
        operatingHours: h.operatingHours,
        availableBloodGroups: groups,
        bloodInventory: mergedInventory,
        inventoryEntries,
        compatibleMatches,
        compatibleTotalUnits,
        lastUpdatedLabel: formatInventoryTimestamp(mergedUpdatedAt),
        isSampleData: h.isSampleData,
        distanceKm,
      });
    });

    bloodBanks.forEach((b) => {
      if (b.hospitalId && coveredHospitalIds.has(b.hospitalId)) return;
      if (
        normalizedCity &&
        !`${b.city || ''} ${b.address || ''}`.toLowerCase().includes(normalizedCity)
      ) {
        return;
      }
      const groups = b.availableBloodGroups || [];
      const { inventoryEntries, compatibleMatches, compatibleTotalUnits } = evaluateInventory(
        b.bloodInventory
      );

      if (inventoryEntries.length > 0 && compatibleMatches.length === 0) {
        return;
      }
      if (
        inventoryEntries.length === 0 &&
        groups.length > 0 &&
        !groups.some((g) => compatibleGroups.includes(g))
      ) {
        return;
      }
      const distanceKm = location
        ? calculateDistanceKm(location.lat, location.lng, b.lat, b.lng)
        : null;
      if (distanceKm !== null && distanceKm > maxRadiusKm) return;

      items.push({
        id: b.id,
        name: b.name,
        kind: 'Blood Bank',
        address: b.address,
        city: b.city,
        phone: b.phone,
        lat: b.lat,
        lng: b.lng,
        operatingHours: b.operatingHours,
        availableBloodGroups: groups,
        bloodInventory: b.bloodInventory,
        inventoryEntries,
        compatibleMatches,
        compatibleTotalUnits,
        lastUpdatedLabel: formatInventoryTimestamp(b.inventoryUpdatedAt),
        unitsConfirmed: b.unitsConfirmed,
        isSampleData: b.isSampleData,
        distanceKm,
      });
    });

    return items.sort((a, b) => {
      const aHasUnits = a.compatibleTotalUnits > 0;
      const bHasUnits = b.compatibleTotalUnits > 0;
      if (aHasUnits !== bHasUnits) return aHasUnits ? -1 : 1;
      if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
      return a.name.localeCompare(b.name);
    });
  }, [bloodBanks, hospitals, normalizedCity, compatibleGroups, location, maxRadiusKm, exactOnly, bloodGroup]);

  const handleSendRelay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relayTarget || !firebaseUser) return;
    if (!firebaseUser.emailVerified) {
      setRelayFeedback(t('findBlood.errVerifyRelay'));
      return;
    }

    setSendingRelay(true);
    setRelayFeedback(null);
    try {
      const notifId = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const hospitalText = relayHospital.trim() || 'nearby hospital';
      const customNote = relayMessage.trim() ? ` Note: ${relayMessage.trim()}` : '';
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: relayTarget.uid,
        senderUid: firebaseUser.uid,
        title: `Compatible ${bloodGroup} Blood Request Nearby`,
        message: `${profile?.fullName || 'A verified RaktaSetu user'} is seeking compatible blood (${bloodGroup}) near ${hospitalText}.${customNote}`,
        type: 'match_alert',
        read: false,
        createdAt: serverTimestamp(),
      });
      setRelayFeedback(t('findBlood.relaySent', { name: relayTarget.displayLabel }));
      setRelayTarget(null);
      setRelayHospital('');
      setRelayMessage('');
    } catch {
      setRelayFeedback(t('findBlood.relayFailed'));
    } finally {
      setSendingRelay(false);
    }
  };

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Title Bar */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
            {t('findBlood.eyebrow')}
          </p>
          <h1 className="font-display text-2xl font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('findBlood.title')}
          </h1>
          <p className="text-xs sm:text-sm text-[#525860] dark:text-[#A3ABB4] max-w-3xl">
            {t('findBlood.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onNavigate('emergency-request', {
              bloodGroup,
              city: cityFilter.trim() || undefined,
              emergencyTab: 'submit',
            })
          }
          className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] shrink-0 self-start md:self-auto cursor-pointer min-h-[38px]"
        >
          {t('findBlood.submitEmergencyBtn')}
        </button>
      </div>

      {/* Search & Filter Panel */}
      <section className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
        <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-2.5">
          <h2 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
            Search Criteria & Filters
          </h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label
                htmlFor="fb-blood-group"
                className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
              >
                {t('findBlood.labelBloodGroup')}
              </label>
              <select
                id="fb-blood-group"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                className={`${inputClass} font-mono font-semibold`}
              >
                {ALL_BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="fb-city"
                className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
              >
                {t('findBlood.labelCity')}
              </label>
              <input
                id="fb-city"
                type="text"
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                placeholder={t('findBlood.cityPlaceholder')}
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="fb-radius"
                className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
              >
                {t('findBlood.labelRadius')}
              </label>
              <select
                id="fb-radius"
                value={maxRadiusKm}
                onChange={(e) => setMaxRadiusKm(Number(e.target.value))}
                className={inputClass}
              >
                {[5, 10, 25, 50, 100].map((km) => (
                  <option key={km} value={km}>
                    {t('findBlood.withinKm', { km })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                onClick={() => void requestLiveGPS()}
                disabled={permissionState === 'requesting'}
                className="w-full px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold disabled:opacity-60 cursor-pointer min-h-[38px]"
              >
                {permissionState === 'requesting'
                  ? t('common.loading')
                  : location
                    ? t('findBlood.refreshGps')
                    : t('findBlood.useCurrentLocation')}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EBEEF0] dark:border-[#2C313A] text-xs">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#252525] dark:text-[#ECEEF0]">
                <input
                  type="checkbox"
                  checked={!exactOnly}
                  onChange={(e) => setExactOnly(!e.target.checked)}
                  className="accent-[#7A1F2B]"
                />
                <span>
                  {t('findBlood.includeCompatible', { groups: compatibleGroups.join(', ') })}
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#252525] dark:text-[#ECEEF0]">
                <input
                  type="checkbox"
                  checked={onlyAvailableDonors}
                  onChange={(e) => setOnlyAvailableDonors(e.target.checked)}
                  className="accent-[#7A1F2B]"
                />
                <span>{t('findBlood.availableOnly')}</span>
              </label>
            </div>
            {location && (
              <span className="font-mono text-[#525860] dark:text-[#A3ABB4] tabular-nums">
                {t('findBlood.gpsActive', {
                  lat: location.lat.toFixed(4),
                  lng: location.lng.toFixed(4),
                })}
              </span>
            )}
          </div>
        </div>
      </section>

      {relayFeedback && (
        <div className="flex items-start justify-between gap-3 rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] px-4 py-3 text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
          <span>{relayFeedback}</span>
          <button
            type="button"
            onClick={() => setRelayFeedback(null)}
            aria-label={t('findBlood.dismissAria')}
            className="text-[#1F5F3B] dark:text-[#7AD19D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] px-4 py-3 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
          {errorMsg}
        </div>
      )}

      {/* Section 1: Verified Blood Banks & Hospitals Table */}
      <section className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
        <div className="px-5 py-3.5 border-b border-[#D9DDE1] dark:border-[#343A42] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
              {t('findBlood.verifiedHeading', { count: matchedFacilities.length })}
            </h2>
            <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
              {t('findBlood.verifiedSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('hospitals', { hospitalTab: 'gps', bloodGroup })}
            className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3] hover:underline whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            {t('findBlood.liveGpsMapBtn', { count: nearbyPlaces.length })}
          </button>
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-[#525860] dark:text-[#A3ABB4]">
            {t('findBlood.loadingDir')}
          </div>
        ) : matchedFacilities.length === 0 ? (
          <div className="p-6 space-y-3">
            <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
              {t('findBlood.noVerifiedTitle')}
            </p>
            <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed max-w-2xl">
              {t('findBlood.noVerifiedDesc')}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('hospitals', { hospitalTab: 'gps', bloodGroup })}
              className="px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold cursor-pointer"
            >
              {t('findBlood.openGpsMapBtn')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Facility Name
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Location / Distance
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Compatible Blood Units
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Last Updated
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Contact & Hours
                  </th>
                  <th className="py-2.5 px-4 font-semibold">Directions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                {matchedFacilities.map((item) => (
                  <tr
                    key={item.id}
                    className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                  >
                    <td className="py-2.5 px-4 font-semibold text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42]">
                      <div>{item.name}</div>
                      <div className="text-[11px] font-normal text-[#525860] dark:text-[#A3ABB4]">
                        {item.kind === 'Blood Bank'
                          ? t('findBlood.kindBloodBank')
                          : t('findBlood.kindHospital')}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42]">
                      <div className="font-medium text-[#252525] dark:text-[#ECEEF0]">
                        {item.city}
                        {item.distanceKm !== null
                          ? ` (${item.distanceKm.toFixed(2)} ${t('common.km')})`
                          : ''}
                      </div>
                      <div>{item.address}</div>
                    </td>
                    <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {item.compatibleMatches.length > 0 ? (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-[#1F5F3B] dark:text-[#7AD19D]">
                            {item.compatibleTotalUnits}{' '}
                            {item.compatibleTotalUnits === 1 ? 'unit' : 'units'} compatible
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {item.compatibleMatches.map((m) => (
                              <span
                                key={m.bloodGroup}
                                className="px-1.5 py-0.5 rounded-[2px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] font-mono text-[11px] font-bold text-[#1F5F3B] dark:text-[#7AD19D] tabular-nums"
                              >
                                {m.bloodGroup}: {m.units}u
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#7A4F0B] dark:text-[#E8C47A] font-medium">
                          {AVAILABILITY_NOT_CONFIRMED_TEXT}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                      {item.lastUpdatedLabel || 'Not updated'}
                    </td>
                    <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                      <div>
                        <a
                          href={`tel:${item.phone}`}
                          className="font-mono font-semibold text-[#252525] dark:text-[#ECEEF0] hover:underline"
                        >
                          {item.phone}
                        </a>
                      </div>
                      <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                        {item.operatingHours || t('findBlood.callToConfirm')}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <a
                        href={buildGoogleMapsDirectionsUrl(
                          item.lat,
                          item.lng,
                          location?.lat,
                          location?.lng,
                          item.name
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block px-3 py-1.5 rounded-[3px] bg-white dark:bg-[#24282F] hover:bg-[#F5F6F7] dark:hover:bg-[#2C313A] text-[#252525] dark:text-[#ECEEF0] border border-[#D9DDE1] dark:border-[#343A42] font-semibold"
                      >
                        {t('common.directions')}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {nearbyPlaces.length > 0 && (
          <div className="border-t border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#121417] px-5 py-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('findBlood.liveDiscoveredTitle', { count: nearbyPlaces.length })}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('hospitals', { hospitalTab: 'gps', bloodGroup })}
                className="font-semibold text-[#7A1F2B] dark:text-[#E598A3] hover:underline cursor-pointer"
              >
                {t('findBlood.viewAllOnMap')}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {nearbyPlaces.slice(0, 3).map((p) => (
                <div
                  key={p.placeId}
                  className="flex items-center justify-between text-xs bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] px-3 py-2"
                >
                  <span className="font-medium text-[#252525] dark:text-[#ECEEF0] truncate pr-2">
                    {p.name}
                  </span>
                  <span className="font-mono text-[#7A1F2B] dark:text-[#E598A3] shrink-0 tabular-nums">
                    {p.distanceKm.toFixed(1)} {t('common.km')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 2: Available Registered Donors Table */}
      <section className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
        <div className="px-5 py-3.5 border-b border-[#D9DDE1] dark:border-[#343A42]">
          <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('findBlood.availableDonorsHeading', { count: matchedDonors.length })}
          </h2>
          <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
            {t('findBlood.privacySubtitle')}
          </p>
        </div>

        {!firebaseUser ? (
          <div className="p-6 space-y-3">
            <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
              {t('findBlood.signInDonorsTitle')}
            </p>
            <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed max-w-2xl">
              {t('findBlood.signInDonorsDesc')}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] cursor-pointer"
            >
              {t('findBlood.signInRegisterBtn')}
            </button>
          </div>
        ) : loading ? (
          <div className="p-6 text-center text-xs text-[#525860] dark:text-[#A3ABB4]">
            {t('findBlood.checkingDonors')}
          </div>
        ) : matchedDonors.length === 0 ? (
          <div className="p-6 space-y-3">
            <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
              {t('findBlood.noDonorsTitle', { bloodGroup })}
              {cityFilter ? t('findBlood.noDonorsInCity', { city: cityFilter }) : ''}.
            </p>
            <p className="text-xs text-[#525860] dark:text-[#A3ABB4] leading-relaxed max-w-2xl">
              {t('findBlood.noDonorsDesc')}
            </p>
            <button
              type="button"
              onClick={() =>
                onNavigate('emergency-request', {
                  bloodGroup,
                  city: cityFilter.trim() || undefined,
                  emergencyTab: 'submit',
                })
              }
              className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] cursor-pointer"
            >
              {t('findBlood.createEmergencyBtn')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Blood Group
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Donor Identifier
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    City / Distance
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Match Type
                  </th>
                  <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                    Age & Relay Mode
                  </th>
                  <th className="py-2.5 px-4 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                {matchedDonors.map((donor) => (
                  <tr
                    key={donor.uid}
                    className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                  >
                    <td className="py-2.5 px-4 font-mono font-bold text-[#7A1F2B] dark:text-[#E598A3] border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                      {donor.bloodGroup}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {donor.displayLabel}
                    </td>
                    <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {donor.city}
                      {donor.distanceKm !== null
                        ? ` (${donor.distanceKm.toFixed(2)} ${t('common.km')})`
                        : ''}
                    </td>
                    <td className="py-2.5 px-4 text-[#252525] dark:text-[#ECEEF0] border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {donor.exactMatch
                        ? t('findBlood.exactMatch')
                        : t('findBlood.compatibleFor', { bloodGroup })}
                    </td>
                    <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42]">
                      {t('findBlood.ageLabel', { age: donor.age })} ·{' '}
                      {t(`contactMethod.${donor.preferredContactMethod || 'in_app'}`)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setRelayTarget(donor);
                          setRelayFeedback(null);
                        }}
                        className="px-3 py-1.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] cursor-pointer"
                      >
                        {t('findBlood.sendRelayBtn')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Mandatory Clinical Verification Disclaimer */}
      <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] p-4 text-xs text-[#7A4F0B] dark:text-[#E8C47A] leading-relaxed">
        <strong>{t('findBlood.medicalNoticeTitle')}</strong> {BLOOD_COMPATIBILITY_DISCLAIMER}
      </div>

      {/* Secure Relay Modal */}
      {relayTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('findBlood.modalTitle')}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] max-w-md w-full overflow-hidden">
            <div className="bg-[#7A1F2B] text-white px-5 py-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold">{t('findBlood.modalTitle')}</h3>
                <p className="text-[11px] text-[#F3D5D9]">
                  {t('findBlood.modalTo', {
                    name: relayTarget.displayLabel,
                    bloodGroup: relayTarget.bloodGroup,
                    city: relayTarget.city,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRelayTarget(null)}
                aria-label={t('findBlood.modalCloseAria')}
                className="p-1 text-white hover:underline cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendRelay} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('findBlood.modalHospitalLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={relayHospital}
                  onChange={(e) => setRelayHospital(e.target.value)}
                  placeholder={t('findBlood.modalHospitalPlaceholder')}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('findBlood.modalNoteLabel')}
                </label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={relayMessage}
                  onChange={(e) => setRelayMessage(e.target.value)}
                  placeholder={t('findBlood.modalNotePlaceholder')}
                  className={inputClass}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                <button
                  type="button"
                  onClick={() => setRelayTarget(null)}
                  className="px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={sendingRelay}
                  className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] disabled:opacity-60 cursor-pointer"
                >
                  {sendingRelay ? t('common.saving') : t('findBlood.modalSendBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
