import React, { useEffect, useMemo, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import type { RoutePrefill } from '../App.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import { HospitalInventoryManager } from '../components/HospitalInventoryManager.tsx';
import { NearbyHospitalsMap } from '../components/NearbyHospitalsMap.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useLocation } from '../context/LocationContext.tsx';
import { db } from '../lib/firebase.ts';
import type {
  BloodBankRecord,
  BloodGroup,
  BloodInventoryMap,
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

interface HospitalsPageProps {
  onNavigate: (route: PageRoute, prefill?: RoutePrefill) => void;
  verifiedHospitals: HospitalRecord[];
  initialTab?: 'gps' | 'verified' | 'inventory' | 'register';
  initialBloodGroup?: BloodGroup;
}

export const HospitalsPage: React.FC<HospitalsPageProps> = ({
  onNavigate,
  verifiedHospitals,
  initialTab,
  initialBloodGroup,
}) => {
  const { t } = useTranslation();
  const { firebaseUser, profile } = useAuth();
  const { location, requestLiveGPS } = useLocation();
  const placesLib = useMapsLibrary('places');

  const [activeTab, setActiveTab] = useState<'gps' | 'verified' | 'inventory' | 'register'>(
    initialTab || 'gps'
  );
  const [verifiedBanks, setVerifiedBanks] = useState<BloodBankRecord[]>([]);
  const [myHospitals, setMyHospitals] = useState<HospitalRecord[]>([]);
  const [directoryFilter, setDirectoryFilter] = useState('');
  const [directoryBloodGroup, setDirectoryBloodGroup] = useState<BloodGroup | ''>(
    initialBloodGroup || ''
  );
  const [inventoryRefreshKey, setInventoryRefreshKey] = useState(0);

  const [orgName, setOrgName] = useState('');
  const [bloodBankName, setBloodBankName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [operatingHours, setOperatingHours] = useState('24 Hours Emergency & Blood Bank');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [documentNotes, setDocumentNotes] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [selectedGroups, setSelectedGroups] = useState<BloodGroup[]>([]);
  const [lookingUpCoords, setLookingUpCoords] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState<string | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialBloodGroup) setDirectoryBloodGroup(initialBloodGroup);
  }, [initialBloodGroup]);

  useEffect(() => {
    let active = true;
    async function loadBanksAndMine() {
      try {
        const bankSnap = await getDocs(
          query(collection(db, 'bloodBanks'), where('verificationStatus', '==', 'verified'))
        );
        if (active) {
          setVerifiedBanks(bankSnap.docs.map((d) => d.data() as BloodBankRecord));
        }
        if (firebaseUser) {
          const mineSnap = await getDocs(
            query(collection(db, 'hospitals'), where('ownerUid', '==', firebaseUser.uid))
          );
          if (active) {
            setMyHospitals(mineSnap.docs.map((d) => d.data() as HospitalRecord));
          }
        }
      } catch {
        // Handled smoothly in directory UI
      }
    }
    void loadBanksAndMine();
    return () => {
      active = false;
    };
  }, [firebaseUser, submitMsg, inventoryRefreshKey]);

  const sortedVerifiedDirectory = useMemo(() => {
    const q = directoryFilter.trim().toLowerCase();
    const bankByHospitalId = new Map<string, BloodBankRecord>();
    verifiedBanks.forEach((b) => {
      if (b.hospitalId) bankByHospitalId.set(b.hospitalId, b);
    });
    const coveredHospitalIds = new Set<string>();

    const rawItems: {
      id: string;
      name: string;
      subtitle: string;
      address: string;
      city: string;
      phone: string;
      lat: number;
      lng: number;
      operatingHours: string;
      availableBloodGroups: BloodGroup[];
      bloodInventory?: BloodInventoryMap;
      inventoryUpdatedAt?: unknown;
      isSampleData?: boolean;
    }[] = [];

    verifiedHospitals.forEach((h) => {
      coveredHospitalIds.add(h.id);
      const linkedBank = bankByHospitalId.get(h.id);
      rawItems.push({
        id: h.id,
        name: h.name,
        subtitle: h.bloodBankName || t('hospitals.partnerHospitalSubtitle'),
        address: h.address,
        city: h.city,
        phone: h.phone,
        lat: h.lat,
        lng: h.lng,
        operatingHours: h.operatingHours,
        availableBloodGroups: h.availableBloodGroups || linkedBank?.availableBloodGroups || [],
        bloodInventory: h.bloodInventory || linkedBank?.bloodInventory,
        inventoryUpdatedAt: h.inventoryUpdatedAt || linkedBank?.inventoryUpdatedAt,
        isSampleData: h.isSampleData,
      });
    });

    verifiedBanks.forEach((b) => {
      if (b.hospitalId && coveredHospitalIds.has(b.hospitalId)) return;
      rawItems.push({
        id: b.id,
        name: b.name,
        subtitle: b.unitsConfirmed
          ? t('hospitals.bankConfirmedSubtitle')
          : t('hospitals.bankSubtitle'),
        address: b.address,
        city: b.city,
        phone: b.phone,
        lat: b.lat,
        lng: b.lng,
        operatingHours: b.operatingHours || t('hospitals.contactForHours'),
        availableBloodGroups: b.availableBloodGroups || [],
        bloodInventory: b.bloodInventory,
        inventoryUpdatedAt: b.inventoryUpdatedAt,
        isSampleData: b.isSampleData,
      });
    });

    return rawItems
      .filter((item) => {
        if (!q) return true;
        return `${item.name} ${item.city} ${item.address}`.toLowerCase().includes(q);
      })
      .map((item) => {
        const inventoryEntries = getInventoryEntries(item.bloodInventory);
        const compatibleMatches = directoryBloodGroup
          ? getCompatibleInventoryMatches(item.bloodInventory, directoryBloodGroup)
          : inventoryEntries;
        const compatibleTotalUnits = getTotalUnits(compatibleMatches);
        return {
          ...item,
          inventoryEntries,
          compatibleMatches,
          compatibleTotalUnits,
          lastUpdatedLabel: formatInventoryTimestamp(item.inventoryUpdatedAt),
          distanceKm: location
            ? calculateDistanceKm(location.lat, location.lng, item.lat, item.lng)
            : null,
        };
      })
      .sort((a, b) => {
        if (directoryBloodGroup) {
          const aHas = a.compatibleTotalUnits > 0;
          const bHas = b.compatibleTotalUnits > 0;
          if (aHas !== bHas) return aHas ? -1 : 1;
        }
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return a.name.localeCompare(b.name);
      });
  }, [verifiedHospitals, verifiedBanks, directoryFilter, directoryBloodGroup, location, t]);

  const toggleGroup = (bg: BloodGroup) => {
    setSelectedGroups((prev) =>
      prev.includes(bg) ? prev.filter((item) => item !== bg) : [...prev, bg]
    );
  };

  const handleUseMyGPSForHospital = async () => {
    const coords = await requestLiveGPS();
    if (coords) {
      setLatStr(coords.lat.toFixed(6));
      setLngStr(coords.lng.toFixed(6));
    }
  };

  const handleLookupAddressCoords = async () => {
    const text = `${orgName} ${address} ${city}`.trim();
    if (!text || !placesLib) return;
    setLookingUpCoords(true);
    setSubmitErr(null);
    try {
      const { Place } = placesLib;
      const { places } = await Place.searchByText({
        textQuery: text,
        fields: ['location', 'formattedAddress'],
        maxResultCount: 1,
      });
      const hit = places?.[0];
      if (!hit?.location) {
        setSubmitErr(t('hospitals.errGeocodeNotFound'));
        return;
      }
      setLatStr(hit.location.lat().toFixed(6));
      setLngStr(hit.location.lng().toFixed(6));
      if (!address && hit.formattedAddress) setAddress(hit.formattedAddress);
    } catch {
      setSubmitErr(t('hospitals.errGeocodeFailed'));
    } finally {
      setLookingUpCoords(false);
    }
  };

  const handleRegisterHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitErr(null);
    setSubmitMsg(null);

    if (!firebaseUser || !firebaseUser.emailVerified) {
      setSubmitErr(t('hospitals.errVerifyAccount'));
      return;
    }

    const latNum = Number(latStr);
    const lngNum = Number(lngStr);
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || latNum === 0 || lngNum === 0) {
      setSubmitErr(t('hospitals.errInvalidCoords'));
      return;
    }

    setSubmitting(true);
    try {
      const hospId = `hosp_${Date.now()}`;
      const verId = `ver_${Date.now()}`;

      const batch = writeBatch(db);
      batch.set(doc(db, 'hospitals', hospId), {
        id: hospId,
        ownerUid: firebaseUser.uid,
        name: orgName.trim(),
        ...(bloodBankName.trim() ? { bloodBankName: bloodBankName.trim() } : {}),
        address: address.trim(),
        city: city.trim(),
        phone: phone.trim(),
        lat: latNum,
        lng: lngNum,
        operatingHours: operatingHours.trim() || '24 Hours',
        availableBloodGroups: selectedGroups,
        licenseNumber: licenseNumber.trim(),
        verificationStatus: 'pending',
        isSampleData: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'verificationRequests', verId), {
        id: verId,
        applicantUid: firebaseUser.uid,
        hospitalId: hospId,
        organizationName: orgName.trim(),
        licenseNumber: licenseNumber.trim(),
        ...(documentNotes.trim() ? { documentNotes: documentNotes.trim() } : {}),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setSubmitMsg(t('hospitals.submitSuccess'));
      setOrgName('');
      setBloodBankName('');
      setAddress('');
      setLicenseNumber('');
      setDocumentNotes('');
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : t('hospitals.errSubmitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#121417] px-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6E7680] focus:border-[#7A1F2B] focus:outline-none min-h-[38px]';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header */}
      <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#7A1F2B] dark:text-[#E598A3]">
            {t('hospitals.eyebrow')}
          </p>
          <h1 className="font-display text-2xl font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('hospitals.title')}
          </h1>
          <p className="text-xs sm:text-sm text-[#525860] dark:text-[#A3ABB4] max-w-3xl">
            {t('hospitals.subtitle')}
          </p>
        </div>

        <div className="inline-flex flex-wrap border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] self-start shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('gps')}
            className={`px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              activeTab === 'gps'
                ? 'bg-[#7A1F2B] text-white'
                : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
            }`}
          >
            {t('hospitals.tabGps')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('verified')}
            className={`px-3.5 py-2 text-xs font-semibold border-l border-[#D9DDE1] dark:border-[#343A42] cursor-pointer ${
              activeTab === 'verified'
                ? 'bg-[#7A1F2B] text-white'
                : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
            }`}
          >
            {t('hospitals.tabVerified', {
              count: sortedVerifiedDirectory.length,
            })}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`px-3.5 py-2 text-xs font-semibold border-l border-[#D9DDE1] dark:border-[#343A42] cursor-pointer ${
              activeTab === 'inventory'
                ? 'bg-[#7A1F2B] text-white'
                : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
            }`}
          >
            Manage Inventory
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`px-3.5 py-2 text-xs font-semibold border-l border-[#D9DDE1] dark:border-[#343A42] cursor-pointer ${
              activeTab === 'register'
                ? 'bg-[#7A1F2B] text-white'
                : 'bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7]'
            }`}
          >
            {t('hospitals.tabRegister')}
          </button>
        </div>
      </div>

      {activeTab === 'gps' && (
        <ErrorBoundary compact title={t('hospitals.mapUnavailable')}>
          <NearbyHospitalsMap
            verifiedHospitals={verifiedHospitals}
            verifiedBanks={verifiedBanks}
            initialBloodGroup={initialBloodGroup}
          />
        </ErrorBoundary>
      )}

      {activeTab === 'inventory' && (
        <HospitalInventoryManager
          onNavigateToRegister={() => setActiveTab('register')}
          onNavigateToAuth={() => onNavigate('auth')}
          onInventorySaved={() => setInventoryRefreshKey((k) => k + 1)}
        />
      )}

      {activeTab === 'verified' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6">
                <label
                  htmlFor="dir-filter"
                  className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
                >
                  Filter Verified Directory
                </label>
                <input
                  id="dir-filter"
                  type="text"
                  value={directoryFilter}
                  onChange={(e) => setDirectoryFilter(e.target.value)}
                  placeholder={t('hospitals.filterPlaceholder')}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor="dir-bg-filter"
                  className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5"
                >
                  Patient Blood Group
                </label>
                <select
                  id="dir-bg-filter"
                  value={directoryBloodGroup}
                  onChange={(e) => setDirectoryBloodGroup(e.target.value as BloodGroup | '')}
                  className={`${inputClass} font-mono font-semibold`}
                >
                  <option value="">All Blood Groups</option>
                  {ALL_BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="button"
                  onClick={() => void requestLiveGPS()}
                  className="w-full px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] min-h-[38px] cursor-pointer"
                >
                  {location ? t('hospitals.sortedByDistance') : t('hospitals.sortByGps')}
                </button>
              </div>
            </div>

            {directoryBloodGroup && (
              <div className="rounded-[3px] bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] p-3 text-xs space-y-1">
                <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                  Compatible RBC donor groups for{' '}
                  <span className="font-mono text-[#7A1F2B] dark:text-[#E598A3]">
                    {directoryBloodGroup}
                  </span>
                  : <span className="font-mono">{getCompatibleDonorGroups(directoryBloodGroup).join(', ')}</span>
                </div>
                <p className="text-[11px] text-[#7A4F0B] dark:text-[#E8C47A]">
                  {BLOOD_COMPATIBILITY_DISCLAIMER}
                </p>
              </div>
            )}
          </div>

          {sortedVerifiedDirectory.length === 0 ? (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('hospitals.noVerifiedTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] max-w-2xl">
                {t('hospitals.noVerifiedDesc')}
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('gps')}
                  className="px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold cursor-pointer"
                >
                  {t('hospitals.openGpsBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className="px-4 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] cursor-pointer"
                >
                  {t('hospitals.registerBtn')}
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]">
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Blood Center / Hospital
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Address & Distance
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Available Blood Inventory (Units)
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Last Updated
                    </th>
                    <th className="py-2.5 px-4 font-semibold border-r border-[#D9DDE1] dark:border-[#343A42]">
                      Verified Phone
                    </th>
                    <th className="py-2.5 px-4 font-semibold">Navigation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                  {sortedVerifiedDirectory.map((item) => {
                    const compatGroups = directoryBloodGroup
                      ? getCompatibleDonorGroups(directoryBloodGroup)
                      : [];
                    return (
                      <tr
                        key={item.id}
                        className="odd:bg-white even:bg-[#F8F9FA] dark:odd:bg-[#1B1E23] dark:even:bg-[#20242A]"
                      >
                        <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                            {item.subtitle} · {item.operatingHours}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-[#525860] dark:text-[#A3ABB4] border-r border-[#D9DDE1] dark:border-[#343A42]">
                          <div>
                            {item.address}, {item.city}
                          </div>
                          {item.distanceKm !== null && (
                            <div className="font-mono font-semibold text-[#7A1F2B] dark:text-[#E598A3] tabular-nums">
                              {item.distanceKm.toFixed(2)} {t('common.km')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 border-r border-[#D9DDE1] dark:border-[#343A42]">
                          {item.inventoryEntries.length > 0 ? (
                            <div className="space-y-1">
                              {directoryBloodGroup && item.compatibleTotalUnits > 0 && (
                                <div className="text-[11px] font-bold text-[#1F5F3B] dark:text-[#7AD19D]">
                                  {item.compatibleTotalUnits} compatible{' '}
                                  {item.compatibleTotalUnits === 1 ? 'unit' : 'units'} for{' '}
                                  {directoryBloodGroup}
                                </div>
                              )}
                              <div className="flex flex-wrap gap-1">
                                {item.inventoryEntries.map((entry) => {
                                  const isCompat =
                                    !directoryBloodGroup ||
                                    compatGroups.includes(entry.bloodGroup);
                                  return (
                                    <span
                                      key={entry.bloodGroup}
                                      className={`px-1.5 py-0.5 rounded-[2px] border font-mono text-[11px] font-bold tabular-nums ${
                                        directoryBloodGroup && isCompat
                                          ? 'bg-[#EDF5F0] dark:bg-[#16291F] border-[#BBD6C6] dark:border-[#2A4D3B] text-[#1F5F3B] dark:text-[#7AD19D]'
                                          : 'bg-white dark:bg-[#121417] border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]'
                                      }`}
                                    >
                                      {entry.bloodGroup}: {entry.units}u
                                    </span>
                                  );
                                })}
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
                        <td className="py-2.5 px-4 font-mono border-r border-[#D9DDE1] dark:border-[#343A42] whitespace-nowrap">
                          <a
                            href={`tel:${item.phone}`}
                            className="font-semibold text-[#252525] dark:text-[#ECEEF0] hover:underline"
                          >
                            {item.phone}
                          </a>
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
                            className="inline-block px-3 py-1.5 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] font-semibold hover:bg-[#F5F6F7]"
                          >
                            {t('common.directions')}
                          </a>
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

      {activeTab === 'register' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRegisterHospital}
            className="lg:col-span-8 bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden"
          >
            <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-5 py-3">
              <h2 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                {t('hospitals.registerTitle')}
              </h2>
              <p className="text-xs text-[#525860] dark:text-[#A3ABB4] mt-0.5">
                {t('hospitals.registerDesc')}
              </p>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {!firebaseUser && (
                <div className="rounded-[3px] bg-[#FDF7EB] dark:bg-[#2B2212] border border-[#E5CFA3] dark:border-[#523F1E] p-4 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#7A4F0B] dark:text-[#E8C47A]">
                    {t('hospitals.signInRegisterNotice', {
                      role: profile?.role ? t(`role.${profile.role}`) : t('role.hospital'),
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('auth')}
                    className="px-3.5 py-2 rounded-[3px] bg-[#7A1F2B] text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {t('common.signIn')}
                  </button>
                </div>
              )}

              {submitMsg && (
                <div className="rounded-[3px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] p-3.5 text-xs text-[#1F5F3B] dark:text-[#7AD19D]">
                  {submitMsg}
                </div>
              )}

              {submitErr && (
                <div className="rounded-[3px] bg-[#FDF2F4] dark:bg-[#2C161A] border border-[#E5B8C0] dark:border-[#5C2630] p-3.5 text-xs text-[#7A1F2B] dark:text-[#F0A8B3]">
                  {submitErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.orgNameLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder={t('hospitals.orgNamePlaceholder')}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.bankNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={bloodBankName}
                    onChange={(e) => setBloodBankName(e.target.value)}
                    placeholder={t('hospitals.bankNamePlaceholder')}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.cityLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={t('hospitals.cityPlaceholder')}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.phoneLabel')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 8192 234567"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('hospitals.addressLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={t('hospitals.addressPlaceholder')}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.latLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={latStr}
                    onChange={(e) => setLatStr(e.target.value)}
                    placeholder="14.464400"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.lngLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={lngStr}
                    onChange={(e) => setLngStr(e.target.value)}
                    placeholder="75.921800"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleUseMyGPSForHospital()}
                    className="flex-1 px-3 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] min-h-[38px] cursor-pointer"
                  >
                    {t('hospitals.useGps')}
                  </button>
                  <button
                    type="button"
                    disabled={lookingUpCoords}
                    onClick={() => void handleLookupAddressCoords()}
                    className="flex-1 px-3 py-2 rounded-[3px] bg-white dark:bg-[#24282F] border border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold hover:bg-[#F5F6F7] disabled:opacity-50 min-h-[38px] cursor-pointer"
                  >
                    {lookingUpCoords ? '...' : t('hospitals.lookup')}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.licenseLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    placeholder="e.g., KA/BB/2026/00142"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                    {t('hospitals.hoursLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('hospitals.confirmedGroupsLabel')}
                </span>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {ALL_BLOOD_GROUPS.map((bg) => {
                    const active = selectedGroups.includes(bg);
                    return (
                      <button
                        key={bg}
                        type="button"
                        onClick={() => toggleGroup(bg)}
                        className={`py-2 rounded-[3px] border font-mono text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-[#7A1F2B] text-white border-[#7A1F2B]'
                            : 'bg-white dark:bg-[#121417] text-[#252525] dark:text-[#ECEEF0] border-[#D9DDE1] dark:border-[#343A42] hover:bg-[#F5F6F7]'
                        }`}
                      >
                        {bg}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#252525] dark:text-[#ECEEF0] mb-1.5">
                  {t('hospitals.notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={documentNotes}
                  onChange={(e) => setDocumentNotes(e.target.value)}
                  placeholder={t('hospitals.notesPlaceholder')}
                  className={inputClass}
                />
              </div>

              <div className="pt-2 border-t border-[#EBEEF0] dark:border-[#2C313A]">
                <button
                  type="submit"
                  disabled={submitting || !firebaseUser}
                  className="px-5 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-semibold border border-[#7A1F2B] disabled:opacity-50 cursor-pointer min-h-[38px]"
                >
                  {submitting ? t('common.saving') : t('hospitals.submitVerification')}
                </button>
              </div>
            </div>
          </form>

          <aside className="lg:col-span-4">
            <div className="bg-white dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px]">
              <div className="bg-[#F0F2F4] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] px-4 py-2.5">
                <h3 className="text-xs font-bold text-[#252525] dark:text-[#ECEEF0]">
                  {t('hospitals.yourFacilitiesTitle', { count: myHospitals.length })}
                </h3>
              </div>
              <div className="p-4">
                {myHospitals.length === 0 ? (
                  <p className="text-xs text-[#525860] dark:text-[#A3ABB4]">
                    {t('hospitals.noFacilitiesYet')}
                  </p>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#D9DDE1] dark:border-[#343A42]">
                        <th className="py-1.5 pr-2 font-semibold">Facility</th>
                        <th className="py-1.5 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBEEF0] dark:divide-[#2C313A]">
                      {myHospitals.map((h) => (
                        <tr key={h.id}>
                          <td className="py-2 pr-2">
                            <div className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                              {h.name}
                            </div>
                            <div className="text-[11px] text-[#525860] dark:text-[#A3ABB4]">
                              {h.city}
                            </div>
                          </td>
                          <td
                            className={`py-2 font-semibold capitalize whitespace-nowrap ${
                              h.verificationStatus === 'verified'
                                ? 'text-[#1F5F3B] dark:text-[#7AD19D]'
                                : h.verificationStatus === 'rejected'
                                  ? 'text-[#7A1F2B] dark:text-[#F0A8B3]'
                                  : 'text-[#7A4F0B] dark:text-[#E8C47A]'
                            }`}
                          >
                            {t(`verificationStatus.${h.verificationStatus}`)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
