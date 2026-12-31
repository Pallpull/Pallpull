import { longitudeScaleFactor } from './map-scale.ts';

export interface DemGrid {
  columns: number;
  rows: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  elevations: number[];
  referenceElevationM: number;
  metersPerWorldUnit: number;
}

const MIN_GRID_CELLS = 40;
const MAX_GRID_CELLS = 56;
const TARGET_SAMPLE_SPACING_METERS = 200;
const MAX_POINTS_PER_REQUEST = 100;
const VERTICAL_SCALE = 0.035;

export async function fetchDemGrid(
  centerLat: number,
  centerLon: number,
  metersPerWorldUnit: number,
  halfExtentMeters = 120,
  signal?: AbortSignal,
): Promise<DemGrid> {
  if (!Number.isFinite(metersPerWorldUnit) || metersPerWorldUnit <= 0) {
    throw new Error('Skala terrain tidak valid.');
  }

  const extent = halfExtentMeters;
  // Keep at least the original 40x40 detail, then add samples for larger GPX areas.
  // The cap limits mobile memory and Open-Meteo request volume.
  const gridCells = Math.max(MIN_GRID_CELLS, Math.min(MAX_GRID_CELLS,
    Math.ceil((extent * 2) / TARGET_SAMPLE_SPACING_METERS) + 1));
  const columns = gridCells;
  const rows = gridCells;
  const minX = -extent;
  const maxX = extent;
  const minZ = -extent;
  const maxZ = extent;
  const cosLat = longitudeScaleFactor(centerLat);
  const coordinates: { lat: number; lon: number }[] = [];

  for (let row = 0; row < rows; row += 1) {
    const z = minZ + (maxZ - minZ) * row / (rows - 1);
    for (let column = 0; column < columns; column += 1) {
      const x = minX + (maxX - minX) * column / (columns - 1);
      coordinates.push({
        lat: centerLat - z / 111320,
        lon: centerLon + x / (111320 * cosLat),
      });
    }
  }

  const batches: { lat: number; lon: number }[][] = [];
  for (let start = 0; start < coordinates.length; start += MAX_POINTS_PER_REQUEST) {
    batches.push(coordinates.slice(start, start + MAX_POINTS_PER_REQUEST));
  }

  // Fetch a small number of batches concurrently, preserving their geographic order.
  const batchResults: number[][] = [];
  for (let start = 0; start < batches.length; start += 4) {
    const group = batches.slice(start, start + 4);
    const results = await Promise.all(group.map(async (batch) => {
      const params = new URLSearchParams({
        latitude: batch.map((point) => point.lat.toFixed(6)).join(','),
        longitude: batch.map((point) => point.lon.toFixed(6)).join(','),
      });
      const response = await fetch(`https://api.open-meteo.com/v1/elevation?${params.toString()}`, { signal });
      if (!response.ok) throw new Error(`Layanan DEM merespons HTTP ${response.status}.`);
      const data = await response.json() as { elevation?: unknown };
      if (!Array.isArray(data.elevation) || data.elevation.length !== batch.length) {
        throw new Error('Data elevasi DEM tidak lengkap.');
      }
      const values = data.elevation.map((value) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          throw new Error('Data elevasi DEM tidak valid.');
        }
        return value;
      });
      return values;
    }));
    batchResults.push(...results);
  }
  const elevations = batchResults.flat();

  const referenceElevationM = elevations.reduce((sum, value) => sum + value, 0) / elevations.length;
  return {
    columns,
    rows,
    minX,
    maxX,
    minZ,
    maxZ,
    elevations,
    referenceElevationM,
    metersPerWorldUnit,
  };
}

export function sampleDemElevation(grid: DemGrid, worldX: number, worldZ: number): number {
  const xMeters = worldX / grid.metersPerWorldUnit;
  const zMeters = worldZ / grid.metersPerWorldUnit;
  const gx = Math.max(0, Math.min(grid.columns - 1,
    (xMeters - grid.minX) / (grid.maxX - grid.minX) * (grid.columns - 1)));
  const gz = Math.max(0, Math.min(grid.rows - 1,
    (zMeters - grid.minZ) / (grid.maxZ - grid.minZ) * (grid.rows - 1)));
  const x0 = Math.floor(gx), z0 = Math.floor(gz);
  const x1 = Math.min(grid.columns - 1, x0 + 1);
  const z1 = Math.min(grid.rows - 1, z0 + 1);
  const tx = gx - x0, tz = gz - z0;
  const at = (x: number, z: number) => grid.elevations[z * grid.columns + x];
  const top = at(x0, z0) * (1 - tx) + at(x1, z0) * tx;
  const bottom = at(x0, z1) * (1 - tx) + at(x1, z1) * tx;
  const elevation = top * (1 - tz) + bottom * tz;
  return elevation;
}

export function sampleDemHeight(grid: DemGrid, worldX: number, worldZ: number): number {
  return (sampleDemElevation(grid, worldX, worldZ) - grid.referenceElevationM) * VERTICAL_SCALE;
}
