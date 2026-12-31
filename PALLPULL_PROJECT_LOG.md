# PALLPULL — Project Log

## Project identity
- Name: PALLPULL
- Type: browser-based 3D trail-running and hiking game
- Visual direction: low-poly realistic, not cartoon
- Main goal: players can explore their own GPX routes from locations worldwide.

## Confirmed technology direction
- Three.js: 3D rendering
- TypeScript: recommended/selected implementation language
- Node.js: backend foundation
- WebSocket: future multiplayer communication
- OpenStreetMap: geographic feature data
- DEM: terrain elevation source
- Dynamic chunk loading and LOD: performance strategy

## Roadmap
1. Stage 1: playable 3D foundation, third-person camera, character selection (2 male, 2 female), keyboard/touch controls, graphics settings, responsive browser support.
2. Stage 2: GPX import, route profile/statistics, automatic DEM acquisition, OSM integration, terrain alignment.
3. Stage 3: stamina, gear/logistics, dynamic weather, Asia/Jakarta day-night cycle.
4. Stage 4: multiplayer, shared sessions, player synchronization.

## Current starter build
- Version: 0.1.0
- Includes: procedural low-poly mountain scene, trees/rocks/trail, third-person character, keyboard movement, mobile joystick, sprint, pause menu, character color selection, graphics pixel-ratio setting.
- Not yet implemented: real DEM, OSM, GPX, server, WebSocket multiplayer, real character models/animations, persistent world, weather simulation.
- Important: current terrain is procedural placeholder geometry, not geographically accurate.

## Next development tasks
- Run `npm install` and `npm run dev`.
- Test desktop and Android browser controls.
- Improve terrain generation and collision/ground sampling.
- Replace placeholder character with four distinct character models.
- Add automated build checks and repository documentation.
- Keep this file updated after each milestone.


## Stage 2 progress — GPX import foundation
- Added a browser-side GPX parser for track points and route points.
- Calculates route distance, cumulative ascent/descent, and min/max elevation when elevation samples exist.
- Added GPX file selection (15 MB limit), route summary, elevation profile, and a visible route overlay in the 3D scene.
- Current limitation: route overlay is fitted to the existing procedural placeholder terrain. It is not yet aligned to real DEM elevation or OSM terrain/features. Large-scale route map projection is simplified for the prototype.
- Added `src/dem.ts`: fetches a route-centred 32×32 elevation grid from Open-Meteo in batches of at most 100 coordinates, then bilinearly samples it to deform the terrain mesh.
- When DEM data loads, terrain, trees, rocks, the provisional trail, and the imported GPX overlay are repositioned against the sampled elevation surface. If the request fails, the procedural terrain remains available.
- DEM vertical relief is visually scaled for the prototype; it is not a surveyed, metre-perfect simulation. GLO-90 source resolution is 90 m, and the current grid samples more sparsely than the source resolution on long routes.
- Attribution and data-quality limitations are shown in the GPX import panel.
- Still missing: browser/device validation, OSM scenery, true route-segment handling, persistent terrain caching, and dynamic terrain chunks.


## OpenStreetMap first pass
- Added `src/osm.ts` to query a bounded GPX-area box from public Overpass endpoints, with a secondary endpoint fallback.
- The scene renders mapped paths/roads and waterways as line features, plus mapped green areas and building footprints as simple flat polygons.
- OSM fetch failure does not block GPX or DEM loading. Previous OSM features are cleared when another GPX route is selected.
- This is an initial static area query, not dynamic chunk loading. Public Overpass services are shared and may throttle or reject requests; production use needs caching and a more dependable data service.
- Polygon surfaces are currently simplified and not fully draped over DEM terrain. This is not a faithful 3D building/forest model.


## Dynamic OSM chunk-loading foundation
- Replaced the single route-wide OSM request with a player-centred chunk loader. The world is divided into 32-unit cells; nearby cells are requested first and distant rendered cells are removed.
- Only one Overpass request is processed at a time. A session cache avoids refetching chunks already loaded, and the queue is pruned as the player moves.
- Chunk loading is triggered after GPX terrain setup and as the player travels. This is an initial streaming foundation, not a complete production streaming system.
- Current cache is in-memory only and is cleared when a new GPX is imported or the page reloads. There is no IndexedDB/offline cache, DEM chunk streaming, mesh LOD, or server-side tile service yet.
- Overpass remains a public shared dependency; large routes and busy periods can still cause missing scenery or delays. Chunk boundaries may also duplicate or clip OSM ways because geometry is currently returned per query area.
- Build and Android browser behaviour have not yet been verified after this change.


## Stage 3 first playable systems — 2026-12-31
- Added stamina that drains while sprinting and recovers while walking or resting. Low stamina reduces movement speed.
- Added three equipment-load presets (light, standard, heavy) that trade movement speed, stamina capacity, drain, and recovery.
- Added a simulated in-game day/night cycle with a visible WIB clock and changing sky, fog, and lighting. The clock advances one in-game minute per real second while gameplay is active.
- Added simulated dynamic weather states (clear, cloudy, rain), with changing visibility/light and a simple rain particle effect. Weather is simulated, not live meteorological data.
- Added stamina, weather, and time indicators to the HUD.
- Limitations: no hydration/food inventory, equipment item slots, shelter, terrain-dependent weather, or real-world weather API integration yet. The current weather and day/night systems are prototype mechanics and require browser/device playtesting.
