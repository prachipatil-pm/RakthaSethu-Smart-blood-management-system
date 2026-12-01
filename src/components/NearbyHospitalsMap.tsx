import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Clock,
  Crosshair,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation } from '../context/LocationContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';
import type {
  BloodBankRecord,
  BloodGroup,
  DiscoveredHospitalPlace,
  HospitalRecord,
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

const RADIUS_OPTIONS = [5, 10, 25, 50];

interface NearbyHospitalsMapProps {
  compact?: boolean;
  onSelectFacility?: (place: DiscoveredHospitalPlace) => void;
  verifiedHospitals?: HospitalRecord[];
  verifiedBanks?: BloodBankRecord[];
  initialBloodGroup?: BloodGroup;
}

type MarkerAnchor = React.ComponentProps<typeof InfoWindow>['anchor'];

interface PlaceLike {
  id?: string | null;
  displayName?: string | null;
  location?: { lat(): number; lng(): number } | null;
  formattedAddress?: string | null;
  nationalPhoneNumber?: string | null;
  internationalPhoneNumber?: string | null;
  businessStatus?: string | null;
  regularOpeningHours?: { weekdayDescriptions?: string[] | null } | null;
  googleMapsURI?: string | null;
  types?: string[] | null;
}

interface EnrichedFacilityPlace extends DiscoveredHospitalPlace {
  allInventoryEntries: { bloodGroup: BloodGroup; units: number }[];
  compatibleMatches: { bloodGroup: BloodGroup; units: number; isExact?: boolean }[];
  compatibleTotalUnits: number;
  hasConfirmedStock: boolean;
  lastUpdatedLabel: string | null;
  isMarkedUnavailable: boolean;
}

function normalizeFacilityName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(hospital|blood|bank|centre|center|medical|institute|clinic|district|government)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSameNearbyFacility(a: DiscoveredHospitalPlace, b: DiscoveredHospitalPlace): boolean {
  const dist = calculateDistanceKm(a.lat, a.lng, b.lat, b.lng);
  if (dist > 0.35) return false;
  const normA = normalizeFacilityName(a.name);
  const normB = normalizeFacilityName(b.name);
  if (!normA || !normB) return dist <= 0.12;
  return normA.includes(normB) || normB.includes(normA);
}

const FacilityMarker: React.FC<{
  place: EnrichedFacilityPlace;
  hasCompatibleHighlight: boolean;
  zIndex: number;
  onRegisterMarker: (id: string, marker: MarkerAnchor) => void;
  onSelect: (place: EnrichedFacilityPlace) => void;
}> = ({ place, hasCompatibleHighlight, zIndex, onRegisterMarker, onSelect }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  useEffect(() => {
    onRegisterMarker(place.placeId, marker);
    return () => {
      onRegisterMarker(place.placeId, null);
    };
  }, [place.placeId, marker, onRegisterMarker]);

  const pinBg = hasCompatibleHighlight
    ? '#1F5F3B'
    : place.category === 'blood_bank'
      ? '#5A151E'
      : '#7A1F2B';

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: place.lat, lng: place.lng }}
      title={place.name}
      zIndex={zIndex}
      onClick={() => onSelect(place)}
    >
      <Pin background={pinBg} borderColor="#FFFFFF" glyphColor="#FFFFFF" />
    </AdvancedMarker>
  );
};

const NearbyHospitalsMapContent: React.FC<NearbyHospitalsMapProps> = ({
  compact = false,
  onSelectFacility,
  verifiedHospitals = [],
  verifiedBanks = [],
  initialBloodGroup,
}) => {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const {
    location,
    permissionState,
    locationError,
    radiusKm,
    setRadiusKm,
    nearbyPlaces,
    setNearbyPlaces,
    requestLiveGPS,
    setManualLocation,
  } = useLocation();

  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const coreLib = useMapsLibrary('core');

  const [manualQuery, setManualQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'hospital' | 'blood_bank'>('all');
  const [patientBloodGroup, setPatientBloodGroup] = useState<BloodGroup | ''>(
    initialBloodGroup || ''
  );
  const [onlyCompatibleStock, setOnlyCompatibleStock] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const markersRef = useRef<Record<string, MarkerAnchor>>({});
  const lastSearchKeyRef = useRef<string>('');

  useEffect(() => {
    if (initialBloodGroup) {
      setPatientBloodGroup(initialBloodGroup);
    }
  }, [initialBloodGroup]);

  const compatibleDonorGroups = useMemo(
    () => (patientBloodGroup ? getCompatibleDonorGroups(patientBloodGroup) : []),
    [patientBloodGroup]
  );

  const handleManualLocationSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const queryText = manualQuery.trim();
    if (!queryText) return;
    if (!placesLib) {
      setSearchError(t('map.errPlacesLoading'));
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    try {
      const { Place } = placesLib;
      const { places } = await Place.searchByText({
        textQuery: queryText,
        fields: ['displayName', 'location', 'formattedAddress'],
        maxResultCount: 1,
      });

      const found = places?.[0];
      if (!found?.location) {
        setSearchError(t('map.errGeocodeNotFound', { query: queryText }));
        return;
      }

      const lat = found.location.lat();
      const lng = found.location.lng();
      setManualLocation({
        lat,
        lng,
        label: found.formattedAddress || found.displayName || queryText,
      });
      lastSearchKeyRef.current = '';
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('OVER_QUERY_LIMIT') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError(t('map.errGeocodeFailed'));
    } finally {
      setIsSearching(false);
    }
  };

  const runNearbyDiscovery = useCallback(
    async (coords: { lat: number; lng: number }, radius: number) => {
      if (!placesLib) return;

      const key = `${coords.lat.toFixed(4)}:${coords.lng.toFixed(4)}:${radius}`;
      if (lastSearchKeyRef.current === key) return;
      lastSearchKeyRef.current = key;

      setIsSearching(true);
      setSearchError(null);

      try {
        const { Place, SearchNearbyRankPreference } = placesLib;
        const clampedMeters = Math.min(radius * 1000, 50000);

        const [hospitalRes, bloodBankRes] = await Promise.all([
          Place.searchNearby({
            fields: [
              'id',
              'displayName',
              'location',
              'formattedAddress',
              'nationalPhoneNumber',
              'internationalPhoneNumber',
              'businessStatus',
              'regularOpeningHours',
              'googleMapsURI',
              'types',
            ],
            locationRestriction: {
              center: coords,
              radius: clampedMeters,
            },
            includedPrimaryTypes: ['hospital'],
            maxResultCount: 20,
            rankPreference: SearchNearbyRankPreference.DISTANCE,
          }),
          Place.searchByText({
            textQuery: 'blood bank',
            fields: [
              'id',
              'displayName',
              'location',
              'formattedAddress',
              'nationalPhoneNumber',
              'internationalPhoneNumber',
              'businessStatus',
              'regularOpeningHours',
              'googleMapsURI',
              'types',
            ],
            locationBias: {
              center: coords,
              radius: clampedMeters,
            },
            maxResultCount: 12,
          }),
        ]);

        const seenIds: Record<string, boolean> = {};
        const merged: DiscoveredHospitalPlace[] = [];

        const pushPlace = (p: PlaceLike, defaultCategory: 'hospital' | 'blood_bank') => {
          if (!p.id || !p.location || seenIds[p.id]) return;
          const pLat = p.location.lat();
          const pLng = p.location.lng();
          const distanceKm = calculateDistanceKm(coords.lat, coords.lng, pLat, pLng);

          if (distanceKm > radius) return;

          seenIds[p.id] = true;
          const displayName = p.displayName || 'Medical Center';
          const isBloodBank =
            defaultCategory === 'blood_bank' || /blood\s*bank|blood\s*cent/i.test(displayName);

          merged.push({
            placeId: p.id,
            name: displayName,
            address: p.formattedAddress || 'Address available on Google Maps',
            phone: p.nationalPhoneNumber || p.internationalPhoneNumber || undefined,
            lat: pLat,
            lng: pLng,
            distanceKm,
            businessStatus: p.businessStatus || undefined,
            operatingHours: p.regularOpeningHours?.weekdayDescriptions?.[0] || 'Call to confirm hours',
            googleMapsUri:
              p.googleMapsURI ||
              buildGoogleMapsDirectionsUrl(pLat, pLng, coords.lat, coords.lng, displayName),
            types: p.types || [],
            category: isBloodBank ? 'blood_bank' : 'hospital',
            source: 'google_places',
            isVerified: false,
          });
        };

        (bloodBankRes.places || []).forEach((p: PlaceLike) => pushPlace(p, 'blood_bank'));
        (hospitalRes.places || []).forEach((p: PlaceLike) => pushPlace(p, 'hospital'));

        merged.sort((a, b) => a.distanceKm - b.distanceKm);
        setNearbyPlaces(merged);

        if (map && coreLib) {
          const bounds = new coreLib.LatLngBounds();
          bounds.extend(coords);
          merged.slice(0, 12).forEach((item) => bounds.extend({ lat: item.lat, lng: item.lng }));
          if (merged.length > 0) {
            map.fitBounds(bounds, 56);
          } else {
            map.setCenter(coords);
            map.setZoom(radius <= 10 ? 13 : 11);
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('OVER_QUERY_LIMIT') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError(t('map.errPlacesQuery'));
      } finally {
        setIsSearching(false);
      }
    },
    [placesLib, map, coreLib, setNearbyPlaces, t]
  );

  useEffect(() => {
    if (location && placesLib) {
      void runNearbyDiscovery({ lat: location.lat, lng: location.lng }, radiusKm);
    }
  }, [location, radiusKm, placesLib, runNearbyDiscovery]);

  // Merge real Firestore verified hospitals/blood banks within active radius with Google Places nearby results
  const combinedFacilities = useMemo<EnrichedFacilityPlace[]>(() => {
    if (!location) return [];

    const bankByHospitalId = new Map<string, BloodBankRecord>();
    verifiedBanks.forEach((b) => {
      if (b.hospitalId) bankByHospitalId.set(b.hospitalId, b);
    });

    const verifiedPlaces: DiscoveredHospitalPlace[] = [];
    const coveredHospitalIds = new Set<string>();

    verifiedHospitals.forEach((h) => {
      const distanceKm = calculateDistanceKm(location.lat, location.lng, h.lat, h.lng);
      if (distanceKm > radiusKm) return;

      coveredHospitalIds.add(h.id);
      const linkedBank = bankByHospitalId.get(h.id);
      const mergedInventory = h.bloodInventory || linkedBank?.bloodInventory;
      const mergedUpdatedAt = h.inventoryUpdatedAt || linkedBank?.inventoryUpdatedAt;
      const mergedGroups = h.availableBloodGroups || linkedBank?.availableBloodGroups || [];

      verifiedPlaces.push({
        placeId: `verified_hosp_${h.id}`,
        verifiedHospitalId: h.id,
        name: h.bloodBankName ? `${h.name} (${h.bloodBankName})` : h.name,
        address: `${h.address}, ${h.city}`,
        phone: h.phone,
        lat: h.lat,
        lng: h.lng,
        distanceKm,
        operatingHours: h.operatingHours,
        googleMapsUri: buildGoogleMapsDirectionsUrl(
          h.lat,
          h.lng,
          location.lat,
          location.lng,
          h.name
        ),
        types: ['hospital', 'blood_bank'],
        category: h.bloodBankName ? 'blood_bank' : 'hospital',
        source: 'verified_registry',
        isVerified: true,
        availableBloodGroups: mergedGroups,
        bloodInventory: mergedInventory,
        inventoryUpdatedAt: mergedUpdatedAt,
      });
    });

    verifiedBanks.forEach((b) => {
      if (b.hospitalId && coveredHospitalIds.has(b.hospitalId)) return;
      const distanceKm = calculateDistanceKm(location.lat, location.lng, b.lat, b.lng);
      if (distanceKm > radiusKm) return;

      verifiedPlaces.push({
        placeId: `verified_bank_${b.id}`,
        verifiedHospitalId: b.hospitalId || b.id,
        name: b.name,
        address: `${b.address}, ${b.city}`,
        phone: b.phone,
        lat: b.lat,
        lng: b.lng,
        distanceKm,
        operatingHours: b.operatingHours || 'Call to confirm hours',
        googleMapsUri: buildGoogleMapsDirectionsUrl(
          b.lat,
          b.lng,
          location.lat,
          location.lng,
          b.name
        ),
        types: ['blood_bank'],
        category: 'blood_bank',
        source: 'verified_registry',
        isVerified: true,
        availableBloodGroups: b.availableBloodGroups || [],
        bloodInventory: b.bloodInventory,
        inventoryUpdatedAt: b.inventoryUpdatedAt,
      });
    });

    // Deduplicate Google Places results that overlap with verified Firestore records
    const mergedRaw: DiscoveredHospitalPlace[] = [...verifiedPlaces];
    nearbyPlaces.forEach((gp) => {
      const dist = calculateDistanceKm(location.lat, location.lng, gp.lat, gp.lng);
      if (dist > radiusKm) return;
      const matchedVerified = verifiedPlaces.find((vp) => isSameNearbyFacility(vp, gp));
      if (matchedVerified) {
        if (!matchedVerified.phone && gp.phone) matchedVerified.phone = gp.phone;
        return;
      }
      mergedRaw.push({
        ...gp,
        distanceKm: dist,
        source: 'google_places',
        isVerified: false,
      });
    });

    // Enrich with real inventory & RBC compatibility calculations
    const enriched: EnrichedFacilityPlace[] = mergedRaw.map((place) => {
      const allInventoryEntries = getInventoryEntries(place.bloodInventory);
      const compatibleMatches = patientBloodGroup
        ? getCompatibleInventoryMatches(place.bloodInventory, patientBloodGroup)
        : allInventoryEntries;
      const compatibleTotalUnits = getTotalUnits(compatibleMatches);
      const hasConfirmedStock = allInventoryEntries.length > 0;
      const lastUpdatedLabel = formatInventoryTimestamp(place.inventoryUpdatedAt);
      const hasInventoryKeys =
        Boolean(place.bloodInventory) && Object.keys(place.bloodInventory || {}).length > 0;
      const isMarkedUnavailable = hasInventoryKeys && allInventoryEntries.length === 0;

      return {
        ...place,
        allInventoryEntries,
        compatibleMatches,
        compatibleTotalUnits,
        hasConfirmedStock,
        lastUpdatedLabel,
        isMarkedUnavailable,
      };
    });

    // Prioritize verified hospitals with compatible verified stock first, then verified facilities, then by distance
    enriched.sort((a, b) => {
      if (patientBloodGroup) {
        const aHasCompat = a.isVerified && a.compatibleTotalUnits > 0;
        const bHasCompat = b.isVerified && b.compatibleTotalUnits > 0;
        if (aHasCompat !== bHasCompat) return aHasCompat ? -1 : 1;

        if (aHasCompat && bHasCompat) {
          const aExact = a.compatibleMatches.some((m) => m.isExact);
          const bExact = b.compatibleMatches.some((m) => m.isExact);
          if (aExact !== bExact && Math.abs(a.distanceKm - b.distanceKm) < 2) {
            return aExact ? -1 : 1;
          }
          return a.distanceKm - b.distanceKm;
        }
      } else {
        const aVerifiedStock = Boolean(a.isVerified && a.hasConfirmedStock);
        const bVerifiedStock = Boolean(b.isVerified && b.hasConfirmedStock);
        if (aVerifiedStock !== bVerifiedStock) return aVerifiedStock ? -1 : 1;
      }

      if (Boolean(a.isVerified) !== Boolean(b.isVerified)) {
        return a.isVerified ? -1 : 1;
      }
      return a.distanceKm - b.distanceKm;
    });

    return enriched;
  }, [location, verifiedHospitals, verifiedBanks, nearbyPlaces, radiusKm, patientBloodGroup]);

  const filteredPlaces = useMemo(() => {
    return combinedFacilities.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (onlyCompatibleStock && patientBloodGroup && !(p.isVerified && p.compatibleTotalUnits > 0)) {
        return false;
      }
      return true;
    });
  }, [combinedFacilities, categoryFilter, onlyCompatibleStock, patientBloodGroup]);

  const compatibleFacilityCount = useMemo(
    () =>
      combinedFacilities.filter((p) => p.isVerified && p.compatibleTotalUnits > 0).length,
    [combinedFacilities]
  );

  const selectedPlace = useMemo(
    () => filteredPlaces.find((p) => p.placeId === selectedPlaceId) || null,
    [filteredPlaces, selectedPlaceId]
  );

  const handleRegisterMarker = useCallback((id: string, marker: MarkerAnchor) => {
    if (marker) {
      markersRef.current[id] = marker;
    } else {
      delete markersRef.current[id];
    }
  }, []);

  const handleSelectMarkerPlace = useCallback(
    (place: EnrichedFacilityPlace) => {
      setSelectedPlaceId(place.placeId);
      onSelectFacility?.(place);
    },
    [onSelectFacility]
  );

  const handleRefreshGPS = async () => {
    lastSearchKeyRef.current = '';
    const coords = await requestLiveGPS();
    if (coords && placesLib) {
      await runNearbyDiscovery({ lat: coords.lat, lng: coords.lng }, radiusKm);
    }
  };

  return (
    <div className="space-y-4">
      {/* Location, Radius & Blood Group Compatibility Toolbar */}
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
              <MapPin className="w-4 h-4 text-[#7A1F2B] dark:text-[#E598A3] shrink-0" />
              <span>
                {location
                  ? t('map.activeLocation', { label: location.label })
                  : t('map.notShared')}
              </span>
            </div>
            {location && (
              <p className="text-xs text-[#525860] dark:text-[#A3ACB7] font-mono tabular-nums">
                {t('map.coordinatesLine', {
                  lat: location.lat.toFixed(5),
                  lng: location.lng.toFixed(5),
                  radius: radiusKm,
                })}
                {location.accuracy ? t('map.gpsAccuracy', { accuracy: location.accuracy }) : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRefreshGPS()}
              disabled={permissionState === 'requesting' || isSearching}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-medium disabled:opacity-60 cursor-pointer"
            >
              {location ? <RefreshCw className="w-4 h-4" /> : <Crosshair className="w-4 h-4" />}
              <span>
                {permissionState === 'requesting'
                  ? t('map.scanningWithin', { radius: radiusKm })
                  : location
                    ? t('map.refreshGps')
                    : t('map.useLiveLocation')}
              </span>
            </button>

            <div className="inline-flex items-center border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
              {RADIUS_OPTIONS.map((km, idx) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => {
                    lastSearchKeyRef.current = '';
                    setRadiusKm(km);
                  }}
                  className={`px-3 py-2 text-xs font-medium tabular-nums cursor-pointer ${
                    idx > 0 ? 'border-l border-[#D9DDE1] dark:border-[#343A42]' : ''
                  } ${
                    radiusKm === km
                      ? 'bg-[#7A1F2B] text-white'
                      : 'bg-[#FFFFFF] dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#F5F6F7] dark:hover:bg-[#2D323A]'
                  }`}
                >
                  {km} {t('common.km')}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Manual City / Address Fallback */}
        <form onSubmit={handleManualLocationSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#525860] dark:text-[#A3ACB7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder={t('map.searchPlaceholder')}
              className="w-full rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#121417] pl-9 pr-3 py-2 text-sm text-[#252525] dark:text-[#ECEEF0] placeholder:text-[#6B7280] focus:border-[#7A1F2B] dark:focus:border-[#E598A3] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!manualQuery.trim() || isSearching}
            className="px-4 py-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] text-sm font-medium hover:bg-[#F5F6F7] dark:hover:bg-[#2D323A] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {t('map.searchArea')}
          </button>
        </form>

        {/* Patient Blood Group Compatibility Selector */}
        <div className="border-t border-[#D9DDE1] dark:border-[#343A42] pt-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <label
                htmlFor="map-patient-blood-group"
                className="block text-xs font-bold text-[#252525] dark:text-[#ECEEF0]"
              >
                Patient Blood Group (RBC Transfusion Compatibility Matching)
              </label>
              <p className="text-[11px] text-[#525860] dark:text-[#A3ACB7]">
                Select the patient&apos;s blood group to identify compatible donor blood units at
                nearby verified hospitals.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                id="map-patient-blood-group"
                value={patientBloodGroup}
                onChange={(e) => {
                  const nextVal = e.target.value as BloodGroup | '';
                  setPatientBloodGroup(nextVal);
                  if (!nextVal) setOnlyCompatibleStock(false);
                }}
                className="rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#121417] px-3 py-1.5 text-xs font-mono font-bold text-[#252525] dark:text-[#ECEEF0] focus:border-[#7A1F2B] focus:outline-none min-h-[34px]"
              >
                <option value="">All Blood Groups</option>
                {ALL_BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    Patient Group: {bg}
                  </option>
                ))}
              </select>

              {patientBloodGroup && (
                <label className="inline-flex items-center gap-1.5 text-xs text-[#252525] dark:text-[#ECEEF0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyCompatibleStock}
                    onChange={(e) => setOnlyCompatibleStock(e.target.checked)}
                    className="accent-[#7A1F2B]"
                  />
                  <span>Only verified compatible stock ({compatibleFacilityCount})</span>
                </label>
              )}
            </div>
          </div>

          {patientBloodGroup && (
            <div className="rounded-[3px] bg-[#F5F6F7] dark:bg-[#121417] border border-[#D9DDE1] dark:border-[#343A42] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[#252525] dark:text-[#ECEEF0]">
                    Compatible Red Cell Groups for{' '}
                    <span className="font-mono text-[#7A1F2B] dark:text-[#E598A3]">
                      {patientBloodGroup}
                    </span>{' '}
                    recipient:
                  </span>
                  {compatibleDonorGroups.map((cg) => (
                    <span
                      key={cg}
                      className={`px-2 py-0.5 rounded-[3px] font-mono text-[11px] font-bold border ${
                        cg === patientBloodGroup
                          ? 'bg-[#7A1F2B] text-white border-[#7A1F2B]'
                          : 'bg-white dark:bg-[#1B1E23] text-[#1F5F3B] dark:text-[#7AD19D] border-[#BBD6C6] dark:border-[#2A4D3B]'
                      }`}
                    >
                      {cg}
                    </span>
                  ))}
                </div>
                {location && (
                  <span className="text-[11px] font-semibold text-[#1F5F3B] dark:text-[#7AD19D]">
                    {compatibleFacilityCount} nearby{' '}
                    {compatibleFacilityCount === 1 ? 'hospital' : 'hospitals'} with verified
                    compatible units
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#7A4F0B] dark:text-[#E8C47A] leading-relaxed">
                <strong>Clinical Notice:</strong> {BLOOD_COMPATIBILITY_DISCLAIMER}
              </p>
            </div>
          )}
        </div>

        {(locationError || searchError) && (
          <div className="flex items-start gap-2.5 rounded-[3px] bg-[#FDF2F4] dark:bg-[#2D171B] border border-[#E3BFC4] dark:border-[#5C2A32] px-3.5 py-2.5 text-xs text-[#7A1F2B] dark:text-[#E598A3]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{searchError || locationError}</span>
          </div>
        )}
      </div>

      {/* Interactive Map + Nearest Results Split */}
      {!location ? (
        <div className="bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-8 text-center">
          <div className="w-11 h-11 rounded-[3px] bg-[#FDF2F4] dark:bg-[#2D171B] border border-[#E3BFC4] dark:border-[#5C2A32] text-[#7A1F2B] dark:text-[#E598A3] flex items-center justify-center mx-auto mb-3">
            <Crosshair className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-[#252525] dark:text-[#ECEEF0]">
            {t('map.shareTitle')}
          </h3>
          <p className="text-sm text-[#525860] dark:text-[#A3ACB7] max-w-md mx-auto mt-1.5 leading-relaxed">
            {t('map.shareDesc')}
          </p>
          <button
            type="button"
            onClick={() => void handleRefreshGPS()}
            className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-sm font-medium cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
            {t('map.allowLocation')}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Map Legend Strip */}
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#525860] dark:text-[#A3ACB7] px-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#252525] inline-block" />
              Your Location
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#1F5F3B] inline-block" />
              {patientBloodGroup
                ? `Verified Compatible ${patientBloodGroup} Units Available`
                : 'Verified Blood Inventory Available'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#7A1F2B] inline-block" />
              Nearby Hospital
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#5A151E] inline-block" />
              Blood Bank
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Interactive Google Map */}
            <div
              className={`${
                compact ? 'lg:col-span-6 h-[360px]' : 'lg:col-span-7 h-[440px] lg:h-[600px]'
              } rounded-[3px] overflow-hidden border border-[#D9DDE1] dark:border-[#343A42] bg-[#F5F6F7] dark:bg-[#24282F] relative`}
            >
              <GoogleMap
                defaultCenter={{ lat: location.lat, lng: location.lng }}
                defaultZoom={13}
                mapId="DEMO_MAP_ID"
                colorScheme={resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={() => setSelectedPlaceId(null)}
                style={{ width: '100%', height: '100%' }}
              >
                {/* Current User Position Marker */}
                <AdvancedMarker
                  position={{ lat: location.lat, lng: location.lng }}
                  title={t('map.markerYourLocation')}
                  zIndex={1000}
                >
                  <Pin background="#252525" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
                </AdvancedMarker>

                {/* Verified & Discovered Hospital & Blood Bank Markers */}
                {filteredPlaces.map((place, index) => {
                  const hasCompatHighlight = Boolean(
                    place.isVerified &&
                      (patientBloodGroup ? place.compatibleTotalUnits > 0 : place.hasConfirmedStock)
                  );
                  return (
                    <FacilityMarker
                      key={place.placeId}
                      place={place}
                      hasCompatibleHighlight={hasCompatHighlight}
                      zIndex={
                        selectedPlaceId === place.placeId
                          ? 999
                          : hasCompatHighlight
                            ? 500 - index
                            : 100 - index
                      }
                      onRegisterMarker={handleRegisterMarker}
                      onSelect={handleSelectMarkerPlace}
                    />
                  );
                })}

                {selectedPlace && markersRef.current[selectedPlace.placeId] && (
                  <InfoWindow
                    anchor={markersRef.current[selectedPlace.placeId]}
                    onCloseClick={() => setSelectedPlaceId(null)}
                  >
                    <div className="max-w-[260px] p-1 space-y-1.5 bg-[#FFFFFF] text-[#252525]">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-[#252525] leading-snug">
                          {selectedPlace.name}
                        </div>
                        {selectedPlace.isVerified && (
                          <span className="text-[10px] font-bold text-[#1F5F3B] shrink-0">
                            Verified
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#525860]">{selectedPlace.address}</div>
                      <div className="text-[11px] font-mono font-semibold text-[#7A1F2B] tabular-nums">
                        {t('common.awayKm', { km: selectedPlace.distanceKm.toFixed(2) })}
                      </div>

                      {/* Inventory in InfoWindow */}
                      <div className="border-t border-[#D9DDE1] pt-1.5 space-y-1">
                        {selectedPlace.isVerified && selectedPlace.hasConfirmedStock ? (
                          <>
                            <div className="text-[10px] font-bold text-[#252525]">
                              {patientBloodGroup
                                ? `Compatible Stock for ${patientBloodGroup} (${selectedPlace.compatibleTotalUnits} units):`
                                : 'Available Blood Inventory:'}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(patientBloodGroup && selectedPlace.compatibleMatches.length > 0
                                ? selectedPlace.compatibleMatches
                                : selectedPlace.allInventoryEntries
                              ).map((entry) => (
                                <span
                                  key={entry.bloodGroup}
                                  className="px-1.5 py-0.5 rounded-[2px] bg-[#EDF5F0] border border-[#BBD6C6] font-mono text-[10px] font-bold text-[#1F5F3B]"
                                >
                                  {entry.bloodGroup}: {entry.units}u
                                </span>
                              ))}
                            </div>
                            {patientBloodGroup && selectedPlace.compatibleMatches.length === 0 && (
                              <div className="text-[10px] text-[#7A4F0B]">
                                No compatible {patientBloodGroup} units listed in stock.
                              </div>
                            )}
                            {selectedPlace.lastUpdatedLabel && (
                              <div className="text-[10px] text-[#525860]">
                                Updated: {selectedPlace.lastUpdatedLabel}
                              </div>
                            )}
                          </>
                        ) : (
                          <div className="text-[11px] text-[#7A4F0B] font-medium">
                            {AVAILABILITY_NOT_CONFIRMED_TEXT}
                          </div>
                        )}
                      </div>

                      {selectedPlace.phone && (
                        <div className="text-[11px] text-[#252525]">
                          {t('map.telPrefix', { phone: selectedPlace.phone })}
                        </div>
                      )}
                      <a
                        href={buildGoogleMapsDirectionsUrl(
                          selectedPlace.lat,
                          selectedPlace.lng,
                          location.lat,
                          location.lng,
                          selectedPlace.name
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7A1F2B] hover:underline pt-0.5"
                      >
                        <span>{t('common.openDirections')}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>

              {isSearching && (
                <div className="absolute top-3 left-3 bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] px-3 py-1.5 text-xs font-medium text-[#252525] dark:text-[#ECEEF0]">
                  {t('map.scanningWithin', { radius: radiusKm })}
                </div>
              )}
            </div>

            {/* Nearest & Compatibility-Prioritized List */}
            <div
              className={`${
                compact ? 'lg:col-span-6' : 'lg:col-span-5'
              } bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] flex flex-col overflow-hidden max-h-[600px]`}
            >
              <div className="px-4 py-3 bg-[#F5F6F7] dark:bg-[#24282F] border-b border-[#D9DDE1] dark:border-[#343A42] flex items-center justify-between gap-2 shrink-0 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold text-[#252525] dark:text-[#ECEEF0]">
                    {t('map.nearbyResultsTitle', { count: filteredPlaces.length })}
                  </h3>
                  <p className="text-xs text-[#525860] dark:text-[#A3ACB7]">
                    {patientBloodGroup
                      ? `Prioritizing verified compatible ${patientBloodGroup} stock within ${radiusKm} km`
                      : t('map.sortedRadius', { radius: radiusKm })}
                  </p>
                </div>
                <div className="inline-flex items-center border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] overflow-hidden">
                  {(
                    [
                      { id: 'all', label: t('map.filterAll') },
                      { id: 'hospital', label: t('map.filterHospitals') },
                      { id: 'blood_bank', label: t('map.filterBloodBanks') },
                    ] as const
                  ).map((tab, idx) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCategoryFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        idx > 0 ? 'border-l border-[#D9DDE1] dark:border-[#343A42]' : ''
                      } ${
                        categoryFilter === tab.id
                          ? 'bg-[#7A1F2B] text-white'
                          : 'bg-[#FFFFFF] dark:bg-[#1B1E23] text-[#252525] dark:text-[#ECEEF0] hover:bg-[#EEF0F3] dark:hover:bg-[#2D323A]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#D9DDE1] dark:divide-[#343A42]">
                {isSearching && filteredPlaces.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#525860] dark:text-[#A3ACB7]">
                    {t('map.findingFacilities')}
                  </div>
                ) : filteredPlaces.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
                      {onlyCompatibleStock && patientBloodGroup
                        ? `No verified hospitals with compatible ${patientBloodGroup} units found within ${radiusKm} km.`
                        : t('map.noFacilitiesRadius', { radius: radiusKm })}
                    </p>
                    <p className="text-xs text-[#525860] dark:text-[#A3ACB7]">
                      {onlyCompatibleStock
                        ? 'Uncheck "Only verified compatible stock" to view all nearby hospitals and contact them directly.'
                        : t('map.noFacilitiesDesc')}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {onlyCompatibleStock && (
                        <button
                          type="button"
                          onClick={() => setOnlyCompatibleStock(false)}
                          className="px-3.5 py-2 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-white dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] text-xs font-semibold cursor-pointer"
                        >
                          Show All Nearby Hospitals
                        </button>
                      )}
                      {radiusKm < 50 && (
                        <button
                          type="button"
                          onClick={() => {
                            lastSearchKeyRef.current = '';
                            setRadiusKm(radiusKm < 25 ? 25 : 50);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[#7A1F2B] hover:bg-[#631822] text-white text-xs font-medium cursor-pointer"
                        >
                          {t('map.expandRadius', { radius: radiusKm < 25 ? 25 : 50 })}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  filteredPlaces.map((place, index) => {
                    const isSelected = selectedPlaceId === place.placeId;
                    const hasCompatMatch = Boolean(
                      patientBloodGroup && place.isVerified && place.compatibleTotalUnits > 0
                    );

                    return (
                      <div
                        key={place.placeId}
                        onClick={() => {
                          setSelectedPlaceId(place.placeId);
                          map?.panTo({ lat: place.lat, lng: place.lng });
                          onSelectFacility?.(place);
                        }}
                        className={`p-3.5 cursor-pointer space-y-2 ${
                          isSelected
                            ? 'bg-[#FDF2F4] dark:bg-[#2D171B]'
                            : index % 2 === 1
                              ? 'bg-[#F5F6F7]/60 dark:bg-[#24282F]/40'
                              : 'bg-[#FFFFFF] dark:bg-[#1B1E23]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="text-sm font-semibold text-[#252525] dark:text-[#ECEEF0]">
                                {place.name}
                              </h4>
                              {place.isVerified && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#EDF5F0] dark:bg-[#16291F] border border-[#BBD6C6] dark:border-[#2A4D3B] text-[10px] font-bold text-[#1F5F3B] dark:text-[#7AD19D]">
                                  <ShieldCheck className="w-3 h-3" />
                                  Verified
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#525860] dark:text-[#A3ACB7]">
                              <span>
                                {place.category === 'blood_bank'
                                  ? t('map.categoryBloodBank')
                                  : t('map.categoryHospital')}
                              </span>
                              <span aria-hidden="true">|</span>
                              <span className="font-mono font-semibold text-[#7A1F2B] dark:text-[#E598A3] tabular-nums">
                                {place.distanceKm.toFixed(2)} {t('common.km')}
                              </span>
                            </div>
                          </div>
                          <a
                            href={buildGoogleMapsDirectionsUrl(
                              place.lat,
                              place.lng,
                              location.lat,
                              location.lng,
                              place.name
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#FFFFFF] dark:bg-[#24282F] text-[#252525] dark:text-[#ECEEF0] text-xs font-medium hover:bg-[#F5F6F7] dark:hover:bg-[#2D323A] whitespace-nowrap shrink-0"
                          >
                            <Navigation className="w-3 h-3 text-[#7A1F2B] dark:text-[#E598A3]" />
                            <span>{t('common.directions')}</span>
                          </a>
                        </div>

                        <p className="text-xs text-[#525860] dark:text-[#A3ACB7] leading-relaxed">
                          {place.address}
                        </p>

                        {/* Blood Availability & Units Section */}
                        <div className="rounded-[3px] border border-[#D9DDE1] dark:border-[#343A42] bg-[#F8F9FA] dark:bg-[#121417] p-2.5 space-y-1.5">
                          {place.isVerified && place.hasConfirmedStock ? (
                            <>
                              {patientBloodGroup && (
                                <div className="text-[11px] font-bold">
                                  {hasCompatMatch ? (
                                    <span className="text-[#1F5F3B] dark:text-[#7AD19D]">
                                      Compatible with {patientBloodGroup}:{' '}
                                      {place.compatibleTotalUnits}{' '}
                                      {place.compatibleTotalUnits === 1 ? 'unit' : 'units'}{' '}
                                      available
                                    </span>
                                  ) : (
                                    <span className="text-[#7A4F0B] dark:text-[#E8C47A]">
                                      No compatible units for {patientBloodGroup} currently in stock
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="flex flex-wrap gap-1.5">
                                {place.allInventoryEntries.map((entry) => {
                                  const isCompat =
                                    !patientBloodGroup ||
                                    compatibleDonorGroups.includes(entry.bloodGroup);
                                  return (
                                    <span
                                      key={entry.bloodGroup}
                                      className={`px-2 py-0.5 rounded-[2px] border font-mono text-[11px] font-bold tabular-nums ${
                                        isCompat && patientBloodGroup
                                          ? 'bg-[#EDF5F0] dark:bg-[#16291F] border-[#BBD6C6] dark:border-[#2A4D3B] text-[#1F5F3B] dark:text-[#7AD19D]'
                                          : 'bg-white dark:bg-[#1B1E23] border-[#D9DDE1] dark:border-[#343A42] text-[#252525] dark:text-[#ECEEF0]'
                                      }`}
                                    >
                                      {entry.bloodGroup}: {entry.units}{' '}
                                      {entry.units === 1 ? 'unit' : 'units'}
                                    </span>
                                  );
                                })}
                              </div>
                              {place.lastUpdatedLabel && (
                                <div className="flex items-center gap-1 text-[11px] text-[#525860] dark:text-[#A3ACB7]">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>Inventory updated: {place.lastUpdatedLabel}</span>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="space-y-1">
                              <div className="text-xs font-medium text-[#7A4F0B] dark:text-[#E8C47A]">
                                {place.isMarkedUnavailable
                                  ? `Currently unavailable (0 units reported). ${AVAILABILITY_NOT_CONFIRMED_TEXT}`
                                  : AVAILABILITY_NOT_CONFIRMED_TEXT}
                              </div>
                              {place.lastUpdatedLabel && (
                                <div className="flex items-center gap-1 text-[11px] text-[#525860] dark:text-[#A3ACB7]">
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>Last inventory update: {place.lastUpdatedLabel}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {place.phone && (
                          <div className="flex items-center gap-1.5 text-xs text-[#252525] dark:text-[#ECEEF0] font-medium">
                            <Phone className="w-3.5 h-3.5 text-[#525860] dark:text-[#A3ACB7]" />
                            <a
                              href={`tel:${place.phone}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-[#7A1F2B] dark:text-[#E598A3] hover:underline font-mono"
                            >
                              {place.phone}
                            </a>
                            {place.isVerified && (
                              <span className="text-[11px] text-[#525860] dark:text-[#A3ACB7]">
                                (Verified contact)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const NearbyHospitalsMap: React.FC<NearbyHospitalsMapProps> = (props) => {
  const rawKey = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const hasMapsApiKey = Boolean(rawKey && rawKey !== 'MY_GOOGLE_MAPS_API_KEY');

  if (!hasMapsApiKey) {
    return (
      <div className="bg-[#FFFFFF] dark:bg-[#1B1E23] border border-[#D9DDE1] dark:border-[#343A42] rounded-[3px] p-6 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#7A1F2B] dark:text-[#E598A3]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Interactive Map Unavailable</span>
        </div>
        <p className="text-xs text-[#525860] dark:text-[#A3ACB7] leading-relaxed">
          Google Maps Platform API key is not configured for this environment. Please enable Google
          Maps in Settings and reload the portal to use live GPS hospital and blood bank discovery.
        </p>
      </div>
    );
  }

  return <NearbyHospitalsMapContent {...props} />;
};
