// Google Maps Platform REST calls (Places API New + Routes API).
// The API key is passed in by the caller. It comes from the user's localStorage, never from the repo.
import { decodePolyline } from './geo.mjs';

export const PLACES_URL = 'https://places.googleapis.com/v1/places:searchText';
export const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';

// Field masks control billing. Only ask for the fields we use.
// Do NOT add places.photos or places.reviews here (they are billed at a higher SKU).
export const PLACES_FIELDS = 'places.id,places.displayName,places.formattedAddress,places.location';
export const ROUTE_FIELDS = 'routes.polyline.encodedPolyline,routes.distanceMeters,routes.duration';

/** Request body for Places API (New) text search, biased to India. */
export function buildSearchBody(query) {
  return { textQuery: query, regionCode: 'IN', languageCode: 'en', maxResultCount: 5 };
}

/** Request body for the Routes API computeRoutes call (driving route between two points). */
export function buildRouteBody(origin, destination) {
  const wp = (p) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  return {
    origin: wp(origin),
    destination: wp(destination),
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_UNAWARE',
    polylineQuality: 'HIGH_QUALITY',
    polylineEncoding: 'ENCODED_POLYLINE',
  };
}

async function post(url, key, fieldMask, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': fieldMask,
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Google API error: ${msg}`);
  }
  return json;
}

/** Search places by text. Returns [{name, address, lat, lng}]. */
export async function searchPlaces(key, query) {
  const json = await post(PLACES_URL, key, PLACES_FIELDS, buildSearchBody(query));
  return (json.places || []).map((p) => ({
    name: p.displayName?.text || p.formattedAddress || 'Unknown',
    address: p.formattedAddress || '',
    lat: p.location.latitude,
    lng: p.location.longitude,
  }));
}

/** Get a driving route. Returns {points:[{lat,lng}], distanceM, durationS}. */
export async function computeRoute(key, origin, destination) {
  const json = await post(ROUTES_URL, key, ROUTE_FIELDS, buildRouteBody(origin, destination));
  const r = json.routes?.[0];
  if (!r?.polyline?.encodedPolyline) throw new Error('Is route ke liye koi driving route nahi mila');
  return {
    points: decodePolyline(r.polyline.encodedPolyline),
    distanceM: r.distanceMeters || 0,
    durationS: parseInt(r.duration || '0', 10) || 0, // e.g. "1234s"
  };
}
