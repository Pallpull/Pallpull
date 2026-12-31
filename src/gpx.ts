export interface GPXPoint {
  lat: number;
  lon: number;
  ele: number | null;
}

export interface GPXRoute {
  name: string;
  points: GPXPoint[];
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

  let distance = 0;
  let ascent = 0;
  let descent = 0;
  const elevations = points.flatMap((point) => point.ele === null ? [] : [point.ele]);
  for (let i = 1; i < points.length; i += 1) {
    distance += distanceMeters(points[i - 1], points[i]);
    const previous = points[i - 1].ele;
    const current = points[i].ele;
    if (previous !== null && current !== null) {
      const delta = current - previous;
      if (delta > 0) ascent += delta;
      else descent -= delta;
    }
  }

  const metadataName = xml.getElementsByTagNameNS('*', 'name')[0]?.textContent?.trim();
  return {
    name: metadataName || 'Rute GPX',
    points,
    distanceKm: distance / 1000,
    ascentM: ascent,
    descentM: descent,
    minElevationM: elevations.length ? elevations.reduce((minimum, value) => Math.min(minimum, value), Infinity) : null,
    maxElevationM: elevations.length ? elevations.reduce((maximum, value) => Math.max(maximum, value), -Infinity) : null,
  };
}
