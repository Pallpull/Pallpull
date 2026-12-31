export interface OsmPoint { lat: number; lon: number; }
export interface OsmWay {
  id: number;
  tags: Record<string, string>;
  geometry: OsmPoint[];
}
export interface OsmNode {
  id: number;
  lat: number;
  lon: number;
  tags: Record<string, string>;
}
export interface OsmData { ways: OsmWay[]; nodes: OsmNode[]; }
interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: OsmPoint[];
}
interface OverpassResponse { elements?: OverpassElement[]; }

export async function fetchOsmWays(south: number, west: number, north: number, east: number, signal?: AbortSignal): Promise<OsmData> {
  const bbox = `(${south},${west},${north},${east})`;
  const query = `[out:json][timeout:25];(
    way["natural"~"wood|scrub|heath"]${bbox};
    way["landuse"~"forest|grass|meadow|orchard"]${bbox};
    way["waterway"]${bbox};
    way["highway"~"path|track|footway|steps|bridleway|service|residential|tertiary|unclassified"]${bbox};
    way["building"]${bbox};
    way["natural"="water"]${bbox};
    way["water"="lake"]${bbox};
    way["barrier"~"fence|wall|handrail|guard_rail|retaining_wall|chain|cable_barrier|barrier_board|hedge|ditch|jersey_barrier|log|rope|gate|lift_gate|swing_gate|bar|entrance|cycle_barrier|motorcycle_barrier|cattle_grid"]${bbox};
    node["barrier"~"gate|lift_gate|swing_gate|bar|bollard|block|entrance|cattle_grid|stile|kissing_gate|turnstile|jersey_barrier|cycle_barrier|motorcycle_barrier"]${bbox};
    node["tourism"="information"]${bbox};
    node["information"~"guidepost|board|map|route_marker|trail_blaze|post"]${bbox};
    node["amenity"="bench"]${bbox};
    node["emergency"="fire_hydrant"]${bbox};
    node["man_made"~"street_lamp|utility_pole"]${bbox};
    node["power"="pole"]${bbox};
    node["highway"="street_lamp"]${bbox};
  );out geom;`;
  const endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  let lastError: unknown = new Error('Layanan OpenStreetMap tidak tersedia.');
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: new URLSearchParams({ data: query }), signal });
      if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
      const data = await response.json() as OverpassResponse;
      const elements = data.elements ?? [];
      const ways = elements.filter((item) => item.type === 'way' && item.geometry && item.geometry.length >= 2)
        .slice(0, 1800).map((item) => ({ id: item.id, tags: item.tags ?? {}, geometry: item.geometry ?? [] }));
      const nodes = elements.filter((item) => item.type === 'node' && Number.isFinite(item.lat) && Number.isFinite(item.lon))
        .slice(0, 700).map((item) => ({ id: item.id, lat: item.lat!, lon: item.lon!, tags: item.tags ?? {} }));
      return { ways, nodes };
    } catch (error) { if (signal?.aborted) throw error; lastError = error; }
  }
  throw lastError;
}
