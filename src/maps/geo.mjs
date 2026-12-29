// Pure geo helpers for the Google Maps driving mode. No DOM, no Google APIs here,
// so everything can be unit tested with `node --test`.

const R = 6371000; // Earth radius in metres
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Great-circle distance between two {lat,lng} points, in metres. */
export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from a to b, in degrees (0 = north, 90 = east). */
export function bearing(a, b) {
  const φ1 = rad(a.lat);
  const φ2 = rad(b.lat);
  const Δλ = rad(b.lng - a.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Move a point by `eastM` metres east and `northM` metres north (flat-earth approximation, fine for short steps). */
export function moveBy(p, eastM, northM) {
  return {
    lat: p.lat + deg(northM / R),
    lng: p.lng + deg(eastM / (R * Math.cos(rad(p.lat)))),
  };
}

/** Smallest signed difference between two angles in degrees, in [-180, 180). */
export function angleDiff(from, to) {
  return ((to - from + 540) % 360) - 180;
}

/** Decode a Google encoded polyline string (the format returned by the Routes API) into {lat,lng} points. */
export function decodePolyline(str) {
  let index = 0;
  let lat = 0;
  let lng = 0;
  const out = [];
  const readValue = () => {
    let result = 0;
    let shift = 0;
    let b;
    do {
      b = str.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < str.length) {
    lat += readValue();
    lng += readValue();
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

/** Precompute cumulative distances along a list of points, so we can find a point at any distance. */
export function buildPath(points) {
  if (points.length < 2) throw new Error('Route mein kam se kam 2 points chahiye');
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversine(points[i - 1], points[i]));
  return { points, cum, total: cum[cum.length - 1] };
}

/** The point and heading at distance `s` metres along the path. */
export function pointAt(path, s) {
  const { points, cum, total } = path;
  const d = Math.min(Math.max(0, s), total);
  // Binary search for the segment that contains d.
  let lo = 0;
  let hi = points.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const segLen = cum[i + 1] - cum[i] || 1;
  const t = (d - cum[i]) / segLen;
  const a = points[i];
  const b = points[i + 1];
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
    heading: bearing(a, b),
    done: d >= total,
  };
}
