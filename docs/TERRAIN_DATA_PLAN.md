# PALLPULL — Terrain Data Integration Plan

## Purpose
This document records the first data-source strategy for converting the current procedural test landscape into a route-centred geographic world.

## Elevation (DEM)

### Initial prototype provider
- Provider: Open-Meteo Elevation API.
- Dataset: Copernicus DEM 2021 GLO-90.
- Nominal source resolution: 90 metres.
- Coverage: worldwide.
- Request limit documented by provider: up to 100 coordinate pairs per request.
- Endpoint: https://api.open-meteo.com/v1/elevation
- Non-commercial prototype requests do not require an API key. Commercial usage requires the provider's customer API arrangement.
- Required acknowledgement: credit the Copernicus programme and Open-Meteo.

### Important quality limitation
GLO-90 is suitable for broad mountain shape and route elevation context, but it is too coarse to reproduce narrow ridgelines, sharp cliffs, gullies, or small trail-side terrain features faithfully. PALLPULL must not present this dataset as high-resolution terrain.

### Integration design
1. Convert GPX WGS84 coordinates to a local metric coordinate frame centred near the route.
2. Build a bounded terrain sampling grid around the route corridor, not an unbounded world-sized grid.
3. Request elevations in batches of no more than 100 coordinate pairs.
4. Cache successful samples by rounded coordinate/grid key and reuse them when chunks reload.
5. Interpolate the sampled DEM for rendered mesh vertices; preserve the raw sample values for route statistics.
6. Prefer valid GPX elevation samples for the route profile when available, while using DEM samples to construct surrounding terrain and fill missing elevations.
7. If the DEM request fails, retain the current procedural terrain and show a clear fallback status rather than blocking play.
8. Keep the elevation provider behind an adapter so a finer-resolution licensed or self-hosted DEM can be added later without rewriting terrain rendering.

## Geographic scenery (OpenStreetMap)

### Prototype approach
- Retrieve only a bounded corridor around the imported route.
- Start with major visible features: paths/tracks, roads, water, buildings, landuse, and natural features.
- Convert returned OSM geometry to the same local coordinate frame used by the DEM.
- Cache results by geographic area and avoid repeated requests while moving between chunks.
- Keep requests sequential or tightly limited; do not fan out large parallel Overpass queries.

### Production warning
Public Overpass servers are shared community infrastructure and may be overloaded or impose usage limits. They are acceptable for controlled prototype testing only. A public game with many players should use regional extracts, a self-hosted service, or a contracted OSM data provider.

### Attribution
Any displayed or distributed OSM-derived data must visibly credit © OpenStreetMap contributors and comply with the Open Database License (ODbL).

## Terrain chunk strategy
- Use the GPX route corridor as the initial area of interest.
- Divide the corridor into bounded chunks with a small overlap to prevent visible seams.
- Load nearby chunks first and unload distant chunks.
- Keep data fetching separate from rendering so cached data can be reused across quality settings.
- Keep mobile memory and request budgets configurable.

## Current status
- GPX parsing and a provisional route overlay exist in the Stage 2 branch.
- Real DEM sampling, OSM feature loading, terrain mesh replacement, chunk streaming, and production caching are not yet implemented.
- The browser build and on-device GPX import still need verification before this work is merged.

## References
- Open-Meteo Elevation API: https://open-meteo.com/en/docs/elevation-api
- OpenStreetMap Overpass API guidance: https://wiki.openstreetmap.org/wiki/Overpass_API
- OpenStreetMap attribution and data licence information: https://www.openstreetmap.org/copyright
