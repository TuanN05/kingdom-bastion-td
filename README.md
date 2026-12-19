# Kingdom Bastion TD

A 2D Stylized Medieval Fantasy Tower Defense game for PC & Android built as a TypeScript monorepo.

## Monorepo Layout

- `packages/shared` (`@kingdom-bastion/shared`) — Pure TypeScript game contract: types, balanced game data (towers, enemies, heroes, spells, tech tree, 5 campaign maps + endless mode), combat/economy/anti-cheat formulas, and unit tests. Zero DOM/Phaser/Node runtime dependencies.
- `apps/client` (`@kingdom-bastion/client`) — Phaser 3 + React + Zustand + Tailwind CSS + Capacitor Android client.
- `apps/server` (`@kingdom-bastion/server`) — Fastify + Zod + SQLite + JWT backend for auth, cloud save sync, leaderboards, and remote config.
- `tools/` — Offline map validation (`validate-maps.ts`) and balance simulation (`balance-sim.ts`) scripts.

## Coordinate System

- Logical battlefield space: `1280 x 720` (16:9).
- Safe HUD margins: top `70px`, bottom `90px`, left/right `24px` (spawn/exit waypoints may sit at map borders `x=0` or `x=1280`).

## Scripts

```bash
npm install
npm run build
npm run test
npm run typecheck
npm run validate:maps
npm run balance:sim
npm run dev          # Starts both server and client
npm run dev:client   # Vite dev server (http://localhost:5173)
npm run dev:server   # Fastify API server (http://localhost:3001)
```
