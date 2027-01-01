import test from 'node:test';
import assert from 'node:assert/strict';
import { collectMapFeatures, fetchRouteImagery, normalizePhoto, type RouteMapFeature } from '../src/imagery.ts';

test('normalizes KartaView photo metadata and rejects non-HTTPS thumbnails', () => {
  const photo = normalizePhoto({
    id: 123,
    lat: '-7.5',
    lng: '110.4',
    heading: -30,
    thumb_url: 'http://example.com/photo.jpg',
    username: 'mapper',
  }, 'kartaview');
  assert.ok(photo);
  assert.equal(photo.id, '123');
  assert.equal(photo.latitude, -7.5);
  assert.equal(photo.longitude, 110.4);
  assert.equal(photo.heading, 330);
  assert.equal(photo.thumbnailUrl, null);
  assert.equal(photo.attribution, 'mapper');
});

test('rejects imagery records with invalid IDs or out-of-range coordinates', () => {
  assert.equal(normalizePhoto({ id: 'x', lat: 91, lng: 10 }, 'kartaview'), null);
  assert.equal(normalizePhoto({ lat: 0, lng: 0 }, 'kartaview'), null);
  assert.equal(normalizePhoto({ id: 'x', geometry: { coordinates: [181, 0] } }, 'mapillary'), null);
});

test('collects valid Mapillary features recursively and deduplicates by ID', () => {
  const features: RouteMapFeature[] = [];
  const seen = new Set<string>();
  collectMapFeatures({
    data: [
      { id: 7, object_type: 'traffic_sign', object_value: 'signage--information', geometry: { type: 'Point', coordinates: [110.4, -7.5] } },
      { id: 7, object_type: 'bench', object_value: 'bench', geometry: { type: 'Point', coordinates: [110.5, -7.6] } },
      { id: 8, object_type: 'bench', geometry: { type: 'Point', coordinates: [110.4, 91] } },
      { id: 9, geometry: { type: 'LineString', coordinates: [[110, -7], [111, -8]] } },
    ],
  }, features, seen);
  assert.equal(features.length, 1);
  assert.equal(features[0].id, '7');
  assert.equal(features[0].objectType, 'traffic_sign');
  assert.equal(features[0].objectValue, 'signage--information');
});


test('passes route cancellation through to every imagery provider request', async () => {
  const originalFetch = globalThis.fetch;
  const controller = new AbortController();
  const signals: (AbortSignal | null | undefined)[] = [];
  let providerRequests = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('imagery-config.json')) {
      return new Response(JSON.stringify({ apiBaseUrl: 'https://imagery.example.test' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    providerRequests += 1;
    signals.push(init?.signal);
    return new Response(JSON.stringify({ data: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const result = await fetchRouteImagery([
      { lat: -7.5, lon: 110.4 },
      { lat: -7.5005, lon: 110.4005 },
    ], [0], controller.signal);

    assert.equal(result.configured, true);
    assert.equal(providerRequests, 6);
    assert.equal(signals.length, 6);
    assert.ok(signals.every((signal) => signal === controller.signal));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
