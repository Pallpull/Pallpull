const MIN_CHUNK_METERS = 48;
const MAX_CHUNK_METERS = 1200;
const TARGET_ROUTE_CHUNKS = 40;

/** Choose a physical OSM chunk width that scales with route length, not scene normalization. */
export function calculateOsmChunkSizeWorld(routeDistanceKm: number, worldUnitsPerMeter: number): number {
  if (!Number.isFinite(routeDistanceKm) || routeDistanceKm <= 0
    || !Number.isFinite(worldUnitsPerMeter) || worldUnitsPerMeter <= 0) {
    throw new Error('Skala chunk peta tidak valid.');
  }
  const targetMeters = Math.min(
    MAX_CHUNK_METERS,
    Math.max(MIN_CHUNK_METERS, routeDistanceKm * 1000 / TARGET_ROUTE_CHUNKS),
  );
  return targetMeters * worldUnitsPerMeter;
}
