export interface GPXPoint {
  lat: number;
  lon: number;
  ele: number | null;
}

export interface GPXRoute {
  name: string;
  points: GPXPoint[];
  /** Index of the first point in each independent GPX segment. */
  segmentStartIndices: number[];
  distanceKm: number;
  ascentM: number;
  descentM: number;
  minElevationM: number | null;
  maxElevationM: number | null;
}

const EARTH_RADIUS_M = 6_371_000;

function distanceMeters(a: GPXPoint, b: GPXPoint): number {
  const toRad = (degrees: number) => degrees * Math.PI / 180;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLat = lat2 - lat1;
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function parseGPX(xmlText: string): GPXRoute {
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (xml.querySelector('parsererror')) {
    throw new Error('File GPX tidak valid atau XML-nya rusak.');
  }

  const trackPoints = Array.from(xml.getElementsByTagNameNS('*', 'trkpt'));
  const routePoints = Array.from(xml.getElementsByTagNameNS('*', 'rtept'));
  const trackSegments = Array.from(xml.getElementsByTagNameNS('*', 'trkseg'));
  const sourcePoints = trackPoints.length ? trackPoints : routePoints;
  if (sourcePoints.length < 2) {
    throw new Error('GPX harus memiliki minimal dua titik track atau route.');
  }

  const points: GPXPoint[] = sourcePoints.map((node) => {
    const lat = Number(node.getAttribute('lat'));
    const lon = Number(node.getAttribute('lon'));
    const elevationNode = Array.from(node.children).find(
      (child) => child.localName.toLowerCase() === 'ele',
    );
    const rawElevation = elevationNode?.textContent?.trim();
    const elevation = rawElevation ? Number(rawElevation) : null;

    if (!Number.isFinite(lat) || !Number.isFinite(lon)
      || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new Error('GPX berisi koordinat yang tidak valid.');
    }
    return {
      lat,
      lon,
      ele: elevation !== null && Number.isFinite(elevation) ? elevation : null,
    };
  });

  const segmentStartIndices: number[] = [0];
  if (trackPoints.length && trackSegments.length) {
    let pointOffset = 0;
    segmentStartIndices.length = 0;
    for (const segment of trackSegments) {
      const segmentPointCount = Array.from(segment.children)
        .filter((child) => child.localName.toLowerCase() === 'trkpt').length;
      if (segmentPointCount > 0) segmentStartIndices.push(pointOffset);
      pointOffset += segmentPointCount;
    }
    if (!segmentStartIndices.length) segmentStartIndices.push(0);
  }

  const segmentStarts = new Set(segmentStartIndices);
  const hasConnectedSegment = segmentStartIndices.some((start, index) => {
    const nextStart = segmentStartIndices[index + 1] ?? points.length;
    return nextStart - start >= 2;
  });
  if (!hasConnectedSegment) {
    throw new Error('GPX tidak memiliki segmen jalur dengan minimal dua titik yang tersambung.');
  }

  let distance = 0;
  let ascent = 0;
  let descent = 0;
  const elevations = points.flatMap((point) => point.ele === null ? [] : [point.ele]);
  for (let i = 1; i < points.length; i += 1) {
    // Separate GPX track segments are not connected by a real route leg.
    if (segmentStarts.has(i)) continue;
    distance += distanceMeters(points[i - 1], points[i]);
    const previous = points[i - 1].ele;
    const current = points[i].ele;
    if (previous !== null && current !== null) {
      const delta = current - previous;
      if (delta > 0) ascent += delta;
      else descent -= delta;
    }
  }

  if (distance < 0.5) {
    throw new Error('GPX tidak memiliki jarak jalur yang dapat dihitung.');
  }

  const metadataName = xml.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim();
  return {
    name: metadataName || 'Rute GPX',
    points,
    segmentStartIndices,
    distanceKm: distance / 1000,
    ascentM: ascent,
    descentM: descent,
    minElevationM: elevations.length ? elevations.reduce((minimum, value) => Math.min(minimum, value), Infinity) : null,
    maxElevationM: elevations.length ? elevations.reduce((maximum, value) => Math.max(maximum, value), -Infinity) : null,
  };
}
