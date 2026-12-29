// Driving rules for the Google Maps mode. Pure functions, so they are unit tested.
// Speed model matches the game (src/game/logic.mjs) so both feel the same.
import { MAX_SPEED, clamp } from '../game/logic.mjs';
import { moveBy, pointAt, angleDiff } from './geo.mjs';

/** Engine, drag and brake, shared by free drive and route drive. */
function stepSpeed(d, input, dt) {
  const throttle = clamp(input.throttle ?? 0, 0, 1);
  const brake = clamp(input.brake ?? 0, 0, 1);
  let a = throttle * 12 * Math.max(0, 1 - d.speed / MAX_SPEED);
  a -= 0.0015 * d.speed * d.speed + (d.speed > 0 ? 0.4 : 0);
  a -= brake * 22;
  d.speed = clamp(d.speed + a * dt, 0, MAX_SPEED);
}

/** Start state at a {lat,lng} point. */
export function createDrive(start) {
  return { lat: start.lat, lng: start.lng, heading: 0, speed: 0, distance: 0, path: null, s: 0, done: false };
}

/** Free drive: steer with A/D, the car moves where it points. */
export function stepFree(d, input, dt) {
  stepSpeed(d, input, dt);
  const steer = clamp(input.steer ?? 0, -1, 1);
  // Turn rate: up to 70 degrees per second at top speed, zero when stopped.
  d.heading = (d.heading + steer * 70 * (d.speed / MAX_SPEED) * dt + 360) % 360;
  const dist = d.speed * dt;
  d.distance += dist;
  const h = (d.heading * Math.PI) / 180;
  const next = moveBy({ lat: d.lat, lng: d.lng }, dist * Math.sin(h), dist * Math.cos(h));
  d.lat = next.lat;
  d.lng = next.lng;
  return d;
}

/** Route drive: the car follows the route automatically. You only control speed. */
export function stepRoute(d, input, dt) {
  stepSpeed(d, input, dt);
  d.s = Math.min(d.path.total, d.s + d.speed * dt);
  const p = pointAt(d.path, d.s);
  d.lat = p.lat;
  d.lng = p.lng;
  // Turn smoothly toward the road direction instead of snapping.
  d.heading = (d.heading + angleDiff(d.heading, p.heading) * Math.min(1, dt * 6) + 360) % 360;
  d.distance = d.s;
  if (p.done) {
    d.speed = 0;
    d.done = true;
  }
  return d;
}
