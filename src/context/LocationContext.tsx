import React, { createContext, useCallback, useContext, useState } from 'react';
import type { DiscoveredHospitalPlace, GeoCoordinates } from '../types/raktasetu.ts';

export type LocationPermissionState = 'idle' | 'requesting' | 'granted' | 'denied' | 'error';

interface LocationContextValue {
  location: GeoCoordinates | null;
  permissionState: LocationPermissionState;
  locationError: string | null;
  radiusKm: number;
  setRadiusKm: (km: number) => void;
  nearbyPlaces: DiscoveredHospitalPlace[];
  setNearbyPlaces: (places: DiscoveredHospitalPlace[]) => void;
  requestLiveGPS: () => Promise<GeoCoordinates | null>;
  setManualLocation: (coords: { lat: number; lng: number; label: string }) => void;
  clearLocation: () => void;
}

const LocationContext = createContext<LocationContextValue | null>(null);

export const LocationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [location, setLocation] = useState<GeoCoordinates | null>(null);
  const [permissionState, setPermissionState] = useState<LocationPermissionState>('idle');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [nearbyPlaces, setNearbyPlaces] = useState<DiscoveredHospitalPlace[]>([]);

  const requestLiveGPS = useCallback((): Promise<GeoCoordinates | null> => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setPermissionState('error');
      setLocationError('Geolocation is not supported by this browser. Please select your city manually.');
      return Promise.resolve(null);
    }

    setPermissionState('requesting');
    setLocationError(null);

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const coords: GeoCoordinates = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: Math.round(position.coords.accuracy),
            label: `Live GPS (${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)})`,
            source: 'gps',
            updatedAt: Date.now(),
          };
          setLocation(coords);
          setPermissionState('granted');
          setLocationError(null);
          resolve(coords);
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setPermissionState('denied');
            setLocationError(
              'Location permission was denied. You can enable browser location access or enter your city/location manually below.'
            );
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            setPermissionState('error');
            setLocationError(
              'Device GPS position is currently unavailable. Please enter your city or address manually.'
            );
          } else {
            setPermissionState('error');
            setLocationError(
              'Location request timed out. Tap Refresh Location or search for your city manually.'
            );
          }
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        }
      );
    });
  }, []);

  const setManualLocation = useCallback(
    (coords: { lat: number; lng: number; label: string }) => {
      setLocation({
        lat: coords.lat,
        lng: coords.lng,
        label: coords.label,
        source: 'manual',
        updatedAt: Date.now(),
      });
      setPermissionState('granted');
      setLocationError(null);
    },
    []
  );

  const clearLocation = useCallback(() => {
    setLocation(null);
    setNearbyPlaces([]);
    setPermissionState('idle');
    setLocationError(null);
  }, []);

  return (
    <LocationContext.Provider
      value={{
        location,
        permissionState,
        locationError,
        radiusKm,
        setRadiusKm,
        nearbyPlaces,
        setNearbyPlaces,
        requestLiveGPS,
        setManualLocation,
        clearLocation,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export function useLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used within LocationProvider');
  return ctx;
}
