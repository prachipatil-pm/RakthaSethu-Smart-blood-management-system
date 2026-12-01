/**
 * Haversine great-circle distance in kilometers between two WGS-84 coordinates.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Number((R * c).toFixed(2));
}

/**
 * Computes a LatLngBoundsLiteral enclosing a circle of radiusKm around (lat, lng).
 * Used to strictly restrict Google Places Text Search to the user's actual region.
 */
export function computeBoundingBox(
  lat: number,
  lng: number,
  radiusKm: number
): { north: number; south: number; east: number; west: number } {
  const clampedKm = Math.min(Math.max(radiusKm, 1), 100);
  const latDelta = clampedKm / 111.32;
  const cosLat = Math.max(Math.cos((lat * Math.PI) / 180), 0.01);
  const lngDelta = clampedKm / (111.32 * cosLat);
  return {
    north: Math.min(90, lat + latDelta),
    south: Math.max(-90, lat - latDelta),
    east: Math.min(180, lng + lngDelta),
    west: Math.max(-180, lng - lngDelta),
  };
}

/**
 * Builds an official Google Maps turn-by-turn directions URL compatible with desktop and Android/iOS mobile browsers.
 */
export function buildGoogleMapsDirectionsUrl(
  destLat: number,
  destLng: number,
  originLat?: number,
  originLng?: number,
  placeName?: string,
  placeId?: string
): string {
  const destination = `${destLat},${destLng}`;
  const params = new URLSearchParams({
    api: '1',
    destination,
    travelmode: 'driving',
  });
  if (
    typeof originLat === 'number' &&
    Number.isFinite(originLat) &&
    typeof originLng === 'number' &&
    Number.isFinite(originLng)
  ) {
    params.set('origin', `${originLat},${originLng}`);
  }
  if (placeId && !placeId.startsWith('registry_')) {
    params.set('destination_place_id', placeId);
  } else if (placeName && !Number.isFinite(destLat)) {
    params.set('destination', placeName);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
