export interface Env {
  MAPILLARY_ACCESS_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
}

const KARTAVIEW_API = 'https://api.kartaview.org/2.0/photo/';
const MAPILLARY_API = 'https://graph.mapillary.com/images';
const MAX_RADIUS_M = 500;
const MAX_MAPILLARY_BBOX_AREA = 0.0099;

function json(data: unknown, status = 200, origin = '*'): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'public, max-age=120',
      'Vary': 'Origin',
    },
  });
}

function validCoordinate(value: string | null, min: number, max: number): number | null {
  if (value === null || value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

async function upstream(url: URL, headers?: HeadersInit): Promise<unknown> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    throw new Error(`Upstream service returned HTTP ${response.status}`);
  }
  return response.json();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? '';
    const allowedOrigin = env.ALLOWED_ORIGIN || 'https://pallpull.github.io';
    if (origin && origin !== allowedOrigin) return json({ error: 'Origin not allowed' }, 403, allowedOrigin);
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': allowedOrigin,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin',
        },
      });
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, allowedOrigin);

    const url = new URL(request.url);
    if (url.pathname === '/health') return json({ ok: true, service: 'pallpull-imagery-proxy' }, 200, allowedOrigin);

    try {
      if (url.pathname === '/api/kartaview/nearby') {
        const lat = validCoordinate(url.searchParams.get('lat'), -90, 90);
        const lng = validCoordinate(url.searchParams.get('lng'), -180, 180);
        const requestedRadius = Number(url.searchParams.get('radius') || 250);
        if (lat === null || lng === null || !Number.isFinite(requestedRadius) || requestedRadius < 25 || requestedRadius > MAX_RADIUS_M) {
          return json({ error: 'Provide valid lat, lng, and radius (25–500 m).' }, 400, allowedOrigin);
        }
        const upstreamUrl = new URL(KARTAVIEW_API);
        upstreamUrl.searchParams.set('lat', String(lat));
        upstreamUrl.searchParams.set('lng', String(lng));
        upstreamUrl.searchParams.set('zoomLevel', '18');
        upstreamUrl.searchParams.set('radius', String(requestedRadius));
        const data = await upstream(upstreamUrl);
        return json({ provider: 'kartaview', fetchedAt: new Date().toISOString(), data }, 200, allowedOrigin);
      }

      if (url.pathname === '/api/mapillary/features') {
        if (!env.MAPILLARY_ACCESS_TOKEN) {
          return json({ error: 'Mapillary is not configured on the server.' }, 503, allowedOrigin);
        }
        const bboxRaw = url.searchParams.get('bbox');
        if (!bboxRaw) return json({ error: 'bbox=west,south,east,north is required.' }, 400, allowedOrigin);
        const bbox = bboxRaw.split(',').map(Number);
        if (bbox.length !== 4 || bbox.some((value) => !Number.isFinite(value))) {
          return json({ error: 'Invalid bbox.' }, 400, allowedOrigin);
        }
        const [west, south, east, north] = bbox;
        if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north ||
            (east - west) * (north - south) >= MAX_MAPILLARY_BBOX_AREA) {
          return json({ error: 'Bounding box is invalid or too large; split the route into smaller areas.' }, 400, allowedOrigin);
        }
        const upstreamUrl = new URL('https://graph.mapillary.com/map_features');
        upstreamUrl.searchParams.set('bbox', bbox.join(','));
        upstreamUrl.searchParams.set('limit', '2000');
        upstreamUrl.searchParams.set('fields', 'id,object_type,object_value,geometry,first_seen_at,last_seen_at');
        const data = await upstream(upstreamUrl, {
          Authorization: `OAuth ${env.MAPILLARY_ACCESS_TOKEN}`,
        });
        return json({ provider: 'mapillary-features', fetchedAt: new Date().toISOString(), data }, 200, allowedOrigin);
      }

      if (url.pathname === '/api/mapillary/images') {
        if (!env.MAPILLARY_ACCESS_TOKEN) {
          return json({ error: 'Mapillary is not configured on the server.' }, 503, allowedOrigin);
        }
        const bboxRaw = url.searchParams.get('bbox');
        if (!bboxRaw) return json({ error: 'bbox=west,south,east,north is required.' }, 400, allowedOrigin);
        const bbox = bboxRaw.split(',').map(Number);
        if (bbox.length !== 4 || bbox.some((value) => !Number.isFinite(value))) {
          return json({ error: 'Invalid bbox.' }, 400, allowedOrigin);
        }
        const [west, south, east, north] = bbox;
        if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north ||
            (east - west) * (north - south) >= MAX_MAPILLARY_BBOX_AREA) {
          return json({ error: 'Bounding box is invalid or too large; split the route into smaller areas.' }, 400, allowedOrigin);
        }
        const upstreamUrl = new URL(MAPILLARY_API);
        upstreamUrl.searchParams.set('bbox', bbox.join(','));
        upstreamUrl.searchParams.set('limit', '100');
        upstreamUrl.searchParams.set('fields', 'id,geometry,computed_geometry,captured_at,compass_angle,computed_compass_angle,altitude,computed_altitude,sequence,width,height,thumb_256_url,creator');
        const data = await upstream(upstreamUrl, {
          Authorization: `OAuth ${env.MAPILLARY_ACCESS_TOKEN}`,
        });
        return json({ provider: 'mapillary', fetchedAt: new Date().toISOString(), data }, 200, allowedOrigin);
      }

      return json({ error: 'Not found' }, 404, allowedOrigin);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown upstream error';
      return json({ error: message }, 502, allowedOrigin);
    }
  },
};
