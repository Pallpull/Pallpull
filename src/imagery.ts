import type { GPXPoint } from './gpx';

export interface RouteImageryResult {
  configured: boolean;
  queriedLocations: number;
  kartaviewPhotos: number;
  mapillaryImages: number;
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

function sampleRoute(points: GPXPoint[], spacingMeters: number, maximum: number, segmentStartIndices: number[] = [0]): GPXPoint[] {
  if (points.length === 0) return [];
  const segmentStarts = new Set(segmentStartIndices);
  let totalDistance = 0;
  for (let i = 1; i < points.length; i += 1) {
    // Independent GPX segments must never be connected by an artificial sampling leg.
    if (segmentStarts.has(i)) continue;
    totalDistance += distanceMeters(points[i - 1], points[i]);
  }

  // Spread a bounded set of samples across the entire route, not only its first kilometres.
  const interval = Math.max(spacingMeters, totalDistance / Math.max(1, maximum - 1));
  const samples: GPXPoint[] = [points[0]];
  let nextSampleAt = interval;
  let travelled = 0;

  for (let i = 1; i < points.length; i += 1) {
    if (segmentStarts.has(i)) continue;
    travelled += distanceMeters(points[i - 1], points[i]);
    if (travelled >= nextSampleAt && samples.length < maximum - 1) {
      samples.push(points[i]);
      nextSampleAt = travelled + interval;
    }
  }

  if (samples[samples.length - 1] !== points[points.length - 1] && samples.length < maximum) {
    samples.push(points[points.length - 1]);
  }
  return samples;
}

function addUniquePhotoRecords(value: unknown, seenIds: Set<string>): number {
  if (Array.isArray(value)) {
    return value.reduce((added, item) => added + addUniquePhotoRecords(item, seenIds), 0);
  }
  if (!value || typeof value !== 'object') return 0;
  const record = value as Record<string, unknown>;
  const id = record.id;
  if (typeof id === 'string' || typeof id === 'number') {
    const key = String(id);
    if (seenIds.has(key)) return 0;
    seenIds.add(key);
    return 1;
  }
  let added = 0;
  for (const key of ['data', 'result', 'results', 'photos', 'photo', 'items', 'response']) {
    if (record[key] !== undefined) added += addUniquePhotoRecords(record[key], seenIds);
  }
  return added;
}

/** Queries public KartaView imagery around a bounded sample of the imported GPX route. */
export async function fetchRouteImagery(points: GPXPoint[], segmentStartIndices: number[] = [0]): Promise<RouteImageryResult> {
  const baseUrl = await getApiBaseUrl();
  if (!baseUrl || points.length < 2) {
    return { configured: false, queriedLocations: 0, kartaviewPhotos: 0, mapillaryImages: 0 };
  }

  const samples = sampleRoute(points, 1000, 12, segmentStartIndices);
  let kartaviewPhotos = 0;
  let mapillaryImages = 0;
  const kartaviewPhotoIds = new Set<string>();
  const mapillaryImageIds = new Set<string>();
  let queriedLocations = 0;

  // Keep provider load modest: at most 24 locations, requested sequentially.
  for (const point of samples) {
    const url = new URL('/api/kartaview/nearby', baseUrl);
    url.searchParams.set('lat', String(point.lat));
    url.searchParams.set('lng', String(point.lon));
    url.searchParams.set('radius', '250');
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) continue;
      const result = await response.json() as ProviderResponse;
      queriedLocations += 1;
      kartaviewPhotos += addUniquePhotoRecords(result.data, kartaviewPhotoIds);
    } catch {
      // One unavailable location must not stop the remaining route lookups.
    }
  }

  // Query Mapillary with small bounding boxes; its token remains server-side.
  for (const point of samples) {
    const halfLat = 0.004;
    const halfLon = 0.004 / Math.max(0.2, Math.cos(point.lat * Math.PI / 180));
    const bbox = [
      point.lon - halfLon,
      point.lat - halfLat,
      point.lon + halfLon,
      point.lat + halfLat,
    ].join(',');
    const url = new URL('/api/mapillary/images', baseUrl);
    url.searchParams.set('bbox', bbox);
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!response.ok) continue;
      const result = await response.json() as ProviderResponse;
      queriedLocations += 1;
      mapillaryImages += addUniquePhotoRecords(result.data, mapillaryImageIds);
    } catch {
      // Keep KartaView results if Mapillary is unavailable.
    }
  }

  return { configured: true, queriedLocations, kartaviewPhotos, mapillaryImages };
}
