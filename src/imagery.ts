import type { GPXPoint } from './gpx';

export type ImageryProvider = 'kartaview' | 'mapillary';

export interface RouteImageryPhoto {
  id: string;
  provider: ImageryProvider;
  latitude: number;
  longitude: number;
  heading: number | null;
  capturedAt: string | null;
  sequenceId: string | null;
  sequenceIndex: number | null;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  attribution: string | null;
}

export interface RouteMapFeature {
  id: string;
  objectType: string;
  objectValue: string;
  latitude: number;
  longitude: number;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
}

export interface RouteImageryResult {
  configured: boolean;
  queriedLocations: number;
  kartaviewPhotos: number;
  mapillaryImages: number;
  mapillaryFeatures: number;
  photos: RouteImageryPhoto[];
  features: RouteMapFeature[];
}

interface ProviderResponse {
  data?: unknown;
}

let apiBaseUrlPromise: Promise<string> | null = null;

async function getApiBaseUrl(): Promise<string> {
  if (!apiBaseUrlPromise) {
    apiBaseUrlPromise = fetch('./imagery-config.json', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return '';
        const config = await response.json() as { apiBaseUrl?: unknown };
        return typeof config.apiBaseUrl === 'string' ? config.apiBaseUrl.trim().replace(/\/$/, '') : '';
      })
      .catch(() => '');
  }
  return apiBaseUrlPromise;
}

function distanceMeters(a: GPXPoint, b: GPXPoint): number {
  const toRad = (degrees: number) => degrees * Math.PI / 180;
  const lat1 = toRad(a.lat), lat2 = toRad(b.lat);
  const dLat = lat2 - lat1, dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(h));
}

export function sampleRoute(points: GPXPoint[], spacingMeters: number, maximum: number, segmentStartIndices: number[] = [0]): GPXPoint[] {
  if (points.length === 0 || maximum <= 0) return [];
  const segmentStarts = [...new Set(segmentStartIndices)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < points.length)
    .sort((a, b) => a - b);
  if (!segmentStarts.includes(0)) segmentStarts.unshift(0);
  const segmentStartSet = new Set(segmentStarts);

  let totalDistance = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (segmentStartSet.has(i)) continue;
    totalDistance += distanceMeters(points[i - 1], points[i]);
  }

  const startBudget = Math.max(1, maximum - 1);
  const selectedStarts = segmentStarts.length <= startBudget
    ? segmentStarts
    : Array.from({ length: startBudget }, (_, i) =>
      segmentStarts[Math.round(i * (segmentStarts.length - 1) / Math.max(1, startBudget - 1))],
    );
  const selected = new Set<number>(selectedStarts);
  selected.add(points.length - 1);

  const interval = Math.max(spacingMeters, totalDistance / Math.max(1, maximum - 1));
  let nextSampleAt = interval;
  let travelled = 0;
  for (let i = 1; i < points.length && selected.size < maximum; i += 1) {
    if (segmentStartSet.has(i)) continue;
    travelled += distanceMeters(points[i - 1], points[i]);
    if (travelled >= nextSampleAt && !selected.has(i)) {
      selected.add(i);
      nextSampleAt = travelled + interval;
    }
  }

  return [...selected].sort((a, b) => a - b).slice(0, maximum).map((index) => points[index]);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function firstValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return null;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function normalizeHeading(value: unknown): number | null {
  const heading = finiteNumber(value);
  return heading === null ? null : ((heading % 360) + 360) % 360;
}

function coordinatesFrom(record: Record<string, unknown>, provider: ImageryProvider): { latitude: number; longitude: number } | null {
  const geometry = asRecord(firstValue(record, ['computed_geometry', 'geometry']));
  const coordinates = geometry && Array.isArray(geometry.coordinates) ? geometry.coordinates : null;
  let latitude: number | null = null;
  let longitude: number | null = null;

  if (coordinates && coordinates.length >= 2) {
    longitude = finiteNumber(coordinates[0]);
    latitude = finiteNumber(coordinates[1]);
  } else if (provider === 'kartaview') {
    latitude = finiteNumber(firstValue(record, ['lat', 'latitude']));
    longitude = finiteNumber(firstValue(record, ['lng', 'lon', 'longitude']));
  }

  if (latitude === null || longitude === null || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return null;
  }
  return { latitude, longitude };
}

export function normalizePhoto(record: Record<string, unknown>, provider: ImageryProvider): RouteImageryPhoto | null {
  const rawId = firstValue(record, ['id', 'photoId', 'photo_id']);
  const coordinates = coordinatesFrom(record, provider);
  if ((typeof rawId !== 'string' && typeof rawId !== 'number') || !coordinates) return null;

  const creator = asRecord(record.creator);
  const attributionValue = firstValue(record, ['username', 'userName', 'creator_name', 'attribution'])
    ?? (creator ? firstValue(creator, ['username', 'name', 'id']) : null);

  const sequence = firstValue(record, ['sequence', 'sequenceId', 'sequence_id']);
  const sequenceRecord = asRecord(sequence);
  const sequenceId = sequenceRecord
    ? firstValue(sequenceRecord, ['id', 'sequence_id'])
    : sequence;
  const sequenceIndex = finiteNumber(firstValue(record, ['sequenceIndex', 'sequence_index', 'sequence_index_in_sequence']));

  return {
    id: String(rawId),
    provider,
    ...coordinates,
    heading: normalizeHeading(firstValue(record, ['computed_compass_angle', 'compass_angle', 'heading', 'direction'])),
    capturedAt: (() => {
      const value = firstValue(record, ['captured_at', 'shotDate', 'shot_date', 'capturedAt']);
      return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
    })(),
    sequenceId: sequenceId === null ? null : String(sequenceId),
    sequenceIndex,
    thumbnailUrl: safeHttpsUrl(firstValue(record, ['thumb_256_url', 'thumb_url', 'thumbnail_url', 'fileurl', 'image_url'])),
    width: finiteNumber(record.width),
    height: finiteNumber(record.height),
    attribution: attributionValue === null ? null : String(attributionValue),
  };
}

function collectPhotos(value: unknown, provider: ImageryProvider, output: RouteImageryPhoto[], seen: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectPhotos(item, provider, output, seen);
    return;
  }
  const record = asRecord(value);
  if (!record) return;

  const photo = normalizePhoto(record, provider);
  if (photo) {
    const key = provider + ':' + photo.id;
    if (!seen.has(key)) {
      seen.add(key);
      output.push(photo);
    }
    return;
  }

  for (const key of ['data', 'result', 'results', 'photos', 'photo', 'items', 'response']) {
    if (record[key] !== undefined) collectPhotos(record[key], provider, output, seen);
  }
}

export function collectMapFeatures(value: unknown, output: RouteMapFeature[], seen: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) collectMapFeatures(item, output, seen);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  const geometry = asRecord(record.geometry);
  const coordinates = geometry && Array.isArray(geometry.coordinates) ? geometry.coordinates : null;
  const id = firstValue(record, ['id']);
  const latitude = coordinates && coordinates.length >= 2 ? finiteNumber(coordinates[1]) : null;
  const longitude = coordinates && coordinates.length >= 2 ? finiteNumber(coordinates[0]) : null;
  if ((typeof id === 'string' || typeof id === 'number') &&
      latitude !== null && longitude !== null &&
      latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) {
    const key = String(id);
    if (!seen.has(key)) {
      seen.add(key);
      output.push({
        id: key,
        objectType: String(firstValue(record, ['object_type']) ?? 'unknown'),
        objectValue: String(firstValue(record, ['object_value']) ?? 'unknown'),
        latitude,
        longitude,
        firstSeenAt: (() => {
          const value = firstValue(record, ['first_seen_at']);
          return typeof value === 'string' ? value : null;
        })(),
        lastSeenAt: (() => {
          const value = firstValue(record, ['last_seen_at']);
          return typeof value === 'string' ? value : null;
        })(),
      });
    }
    return;
  }
  for (const key of ['data', 'features', 'result', 'results', 'items']) {
    if (record[key] !== undefined) collectMapFeatures(record[key], output, seen);
  }
}

async function runLimited<T>(items: T[], concurrency: number, task: (item: T) => Promise<void>): Promise<void> {
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      await task(items[index]);
    }
  });
  await Promise.all(workers);
}

/** Queries public imagery and geospatial Mapillary features around a bounded GPX sample. */
export async function fetchRouteImagery(points: GPXPoint[], segmentStartIndices: number[] = [0], signal?: AbortSignal): Promise<RouteImageryResult> {
  if (signal?.aborted) {
    return { configured: false, queriedLocations: 0, kartaviewPhotos: 0, mapillaryImages: 0, mapillaryFeatures: 0, photos: [], features: [] };
  }
  const baseUrl = await getApiBaseUrl();
  if (!baseUrl || points.length < 2 || signal?.aborted) {
    return { configured: false, queriedLocations: 0, kartaviewPhotos: 0, mapillaryImages: 0, mapillaryFeatures: 0, photos: [], features: [] };
  }

  // Denser sampling improves coverage for providers with a limited search radius, especially KartaView (250 m).
  const samples = sampleRoute(points, 500, 24, segmentStartIndices);
  const photos: RouteImageryPhoto[] = [];
  const seen = new Set<string>();
  const features: RouteMapFeature[] = [];
  const seenFeatures = new Set<string>();
  let queriedLocations = 0;
  const requests: (() => Promise<void>)[] = [];

  for (const point of samples) {
    requests.push(async () => {
      const url = new URL('/api/kartaview/nearby', baseUrl);
      url.searchParams.set('lat', String(point.lat));
      url.searchParams.set('lng', String(point.lon));
      url.searchParams.set('radius', '250');
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
        if (!response.ok) return;
        const result = await response.json() as ProviderResponse;
        queriedLocations += 1;
        collectPhotos(result.data, 'kartaview', photos, seen);
      } catch {
        // One unavailable location must not stop other route lookups.
      }
    });
  }

  for (const point of samples) {
    requests.push(async () => {
      const halfLat = 0.004;
      const halfLon = 0.004 / Math.max(0.2, Math.cos(point.lat * Math.PI / 180));
      const bbox = [point.lon - halfLon, point.lat - halfLat, point.lon + halfLon, point.lat + halfLat].join(',');
      const url = new URL('/api/mapillary/images', baseUrl);
      url.searchParams.set('bbox', bbox);
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
        if (!response.ok) return;
        const result = await response.json() as ProviderResponse;
        queriedLocations += 1;
        collectPhotos(result.data, 'mapillary', photos, seen);
      } catch {
        // Preserve results from other providers and locations.
      }
    });
  }

  for (const point of samples) {
    requests.push(async () => {
      const halfLat = 0.004;
      const halfLon = 0.004 / Math.max(0.2, Math.cos(point.lat * Math.PI / 180));
      const bbox = [point.lon - halfLon, point.lat - halfLat, point.lon + halfLon, point.lat + halfLat].join(',');
      const url = new URL('/api/mapillary/features', baseUrl);
      url.searchParams.set('bbox', bbox);
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
        if (!response.ok) return;
        const result = await response.json() as ProviderResponse;
        queriedLocations += 1;
        collectMapFeatures(result.data, features, seenFeatures);
      } catch {
        // Map features are supplemental; preserve imagery results if unavailable.
      }
    });
  }

  await runLimited(requests, 4, (request) => request());
  return {
    configured: true,
    queriedLocations,
    kartaviewPhotos: photos.filter((photo) => photo.provider === 'kartaview').length,
    mapillaryImages: photos.filter((photo) => photo.provider === 'mapillary').length,
    mapillaryFeatures: features.length,
    photos: photos.slice(0, 100),
    features: features.slice(0, 500),
  };
}
