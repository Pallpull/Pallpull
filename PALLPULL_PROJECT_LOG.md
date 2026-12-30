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
