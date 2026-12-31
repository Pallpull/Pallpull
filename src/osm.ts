export interface OsmWay {
  id: number;
  tags: Record<string, string>;
  geometry: { lat: number; lon: number }[];
}
interface OverpassResponse {
  elements?: { type: string; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[];
}
export async function fetchOsmWays(south: number, west: number, north: number, east: number, signal?: AbortSignal): Promise<OsmWay[]> {
  const bbox = `(${south},${west},${north},${east})`;
  const query = `[out:json][timeout:20];(way[\"natural\"~\"wood|scrub|heath\"]${bbox};way[\"landuse\"~\"forest|grass|meadow|orchard\"]${bbox};way[\"waterway\"]${bbox};way[\"highway\"~\"path|track|footway|steps|bridleway|service|residential|tertiary|unclassified\"]${bbox};way[\"building\"]${bbox};);out geom;`;
  const endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  let lastError: unknown = new Error('Layanan OpenStreetMap tidak tersedia.');
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: new URLSearchParams({ data: query }), signal });
      if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
      const data = await response.json() as OverpassResponse;
      return (data.elements ?? []).filter((item) => item.type === 'way' && item.geometry && item.geometry.length >= 2).slice(0, 1800).map((item) => ({ id: item.id, tags: item.tags ?? {}, geometry: item.geometry ?? [] }));
    } catch (error) { if (signal?.aborted) throw error; lastError = error; }
  }
  throw lastError;
}