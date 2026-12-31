# PALLPULL — Project Log

## Project identity
- Name: PALLPULL
- Type: browser-based 3D trail-running and hiking game
- Visual direction: low-poly realistic, not cartoon
- Main goal: players can explore their own GPX routes from locations worldwide.

## Confirmed technology direction
- Three.js: 3D rendering
- TypeScript: implementation language
- Node.js: backend foundation
- WebSocket: future multiplayer communication
- OpenStreetMap: geographic feature data
- DEM: terrain elevation source
- Dynamic chunk loading and LOD: performance strategy

## Roadmap
1. Stage 1: playable 3D foundation, third-person camera, character selection, keyboard/touch controls, graphics settings, responsive browser support.
2. Stage 2: GPX import, route profile/statistics, DEM, OSM, terrain alignment.
3. Stage 3: stamina, equipment/logistics, dynamic weather, Asia/Jakarta day-night cycle.
4. Stage 4: multiplayer and shared sessions.

## Implemented systems
- Low-poly 3D environment, character, keyboard controls, mobile joystick, sprint, pause, character selection, and graphics settings.
- GPX import, route statistics/profile, DEM elevation sampling, and OSM features with player-centred chunk loading.
- Stamina, equipment-load presets, simulated weather, and simulated WIB day/night cycle.
- Camera orbit controls: drag the game canvas on touch devices or with the mouse; mouse wheel zooms. Camera pitch and distance are clamped.

## Known limitations
- GPX terrain uses a simplified DEM grid and visual vertical scaling; small cliffs and gullies are not represented reliably.
- OSM depends on public Overpass services and may be delayed or throttled. Chunk boundaries can clip or duplicate features.
- Weather is simulated, not live weather. Equipment presets are simplified; hydration, food, item slots, and shelter are not implemented.
- Camera controls, gameplay mechanics, and Android performance still require hands-on browser testing.
- Multiplayer, persistent world/cache, detailed character models/animations, and production terrain LOD remain future work.
