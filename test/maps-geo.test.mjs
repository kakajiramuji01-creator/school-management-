import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine, bearing, moveBy, angleDiff, decodePolyline, buildPath, pointAt } from '../src/maps/geo.mjs';
import { createDrive, stepFree, stepRoute } from '../src/maps/drive.mjs';
import { buildRouteBody, buildSearchBody, PLACES_FIELDS, ROUTE_FIELDS } from '../src/maps/api.mjs';

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} expected ${b}, got ${a}`);

test('haversine: 1 degree of latitude is about 111.2 km', () => {
  near(haversine({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111195, 50);
  assert.equal(haversine({ lat: 26.3, lng: 73 }, { lat: 26.3, lng: 73 }), 0);
});

test('bearing: north is 0, east is 90, south is 180', () => {
  const o = { lat: 26, lng: 73 };
  near(bearing(o, { lat: 27, lng: 73 }), 0, 0.01, 'north');
  near(bearing(o, { lat: 26, lng: 74 }), 90, 0.5, 'east');
  near(bearing(o, { lat: 25, lng: 73 }), 180, 0.01, 'south');
});

test('moveBy: moving 100 m north then measuring returns about 100 m, heading 0', () => {
  const a = { lat: 26.2389, lng: 73.0243 };
  const b = moveBy(a, 0, 100);
  near(haversine(a, b), 100, 0.5);
  near(bearing(a, b), 0, 0.01);
});

test('angleDiff wraps across 0/360', () => {
  assert.equal(angleDiff(350, 10), 20);
  assert.equal(angleDiff(10, 350), -20);
  assert.equal(angleDiff(90, 90), 0);
});

test('decodePolyline matches the Google sample (38.5,-120.2) (40.7,-120.95) (43.252,-126.453)', () => {
  const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(pts.length, 3);
  near(pts[0].lat, 38.5, 1e-5);
  near(pts[0].lng, -120.2, 1e-5);
  near(pts[1].lat, 40.7, 1e-5);
  near(pts[1].lng, -120.95, 1e-5);
  near(pts[2].lat, 43.252, 1e-5);
  near(pts[2].lng, -126.453, 1e-5);
});

test('buildPath and pointAt interpolate along the route and report done at the end', () => {
  const path = buildPath([
    { lat: 26, lng: 73 },
    { lat: 26.001, lng: 73 },
    { lat: 26.001, lng: 73.001 },
  ]);
  assert.ok(path.total > 200);
  const mid = pointAt(path, path.total / 2);
  assert.equal(mid.done, false);
  const end = pointAt(path, path.total + 50);
  assert.equal(end.done, true);
  near(end.lat, 26.001, 1e-9);
  near(end.lng, 73.001, 1e-9);
  near(pointAt(path, 0).heading, 0, 0.01, 'first leg faces north');
  near(pointAt(path, path.total - 1).heading, 90, 0.01, 'last leg faces east');
});

test('buildPath rejects a route with fewer than 2 points', () => {
  assert.throws(() => buildPath([{ lat: 1, lng: 1 }]));
});

test('free drive: holding throttle moves the car north when heading is 0', () => {
  const d = createDrive({ lat: 26, lng: 73 });
  for (let i = 0; i < 120; i++) stepFree(d, { throttle: 1, brake: 0, steer: 0 }, 1 / 60);
  assert.ok(d.speed > 5, 'speed should build up');
  assert.ok(d.lat > 26, 'should move north');
  near(d.lng, 73, 1e-6, 'no sideways drift');
});

test('free drive: steering changes heading, and no steering when stopped', () => {
  const d = createDrive({ lat: 26, lng: 73 });
  stepFree(d, { throttle: 0, brake: 0, steer: 1 }, 0.1);
  assert.equal(d.heading, 0, 'stopped car does not turn');
  for (let i = 0; i < 60; i++) stepFree(d, { throttle: 1, brake: 0, steer: 1 }, 1 / 60);
  assert.ok(d.heading > 0 && d.heading < 180, 'turning right moves heading up from 0');
});

test('route drive: follows the path, reaches the end and stops', () => {
  const path = buildPath([
    { lat: 26, lng: 73 },
    { lat: 26.002, lng: 73 },
  ]);
  const d = createDrive({ lat: 26, lng: 73 });
  d.path = path;
  for (let i = 0; i < 60 * 120 && !d.done; i++) stepRoute(d, { throttle: 1, brake: 0, steer: 0 }, 1 / 60);
  assert.equal(d.done, true);
  near(d.lat, 26.002, 1e-7);
  assert.equal(d.speed, 0);
});

test('request builders: route body uses DRIVE and lat/lng wrappers; masks avoid photos and reviews', () => {
  const body = buildRouteBody({ lat: 26.29, lng: 73.02 }, { lat: 26.3, lng: 73.01 });
  assert.equal(body.travelMode, 'DRIVE');
  assert.deepEqual(body.origin.location.latLng, { latitude: 26.29, longitude: 73.02 });
  assert.deepEqual(body.destination.location.latLng, { latitude: 26.3, longitude: 73.01 });
  assert.ok(ROUTE_FIELDS.includes('routes.polyline.encodedPolyline'));
  assert.ok(!PLACES_FIELDS.includes('photos') && !PLACES_FIELDS.includes('reviews'));
  assert.equal(buildSearchBody('Mehrangarh').textQuery, 'Mehrangarh');
});
