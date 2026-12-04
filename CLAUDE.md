# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install                 # Install all workspace dependencies
npm run dev                 # Server (tsx watch, :3000) + client (Vite, :5173) in parallel
npm run build               # Build engine → shared → server → client (production)
npm start                   # Serve the production build at http://localhost:3000
npm run lint                # ESLint across the repo, no warnings allowed
npm run format              # Prettier, rewrite files
npm run format:check        # Prettier, check only
npm run typecheck           # Type-check every workspace (tsc and svelte-check)
npm test                    # Vitest, one project per package
npm run test:e2e            # E2E: network clients and Playwright browsers against the server build (run build first)
```

In dev, open `http://localhost:5173` (Vite proxies `/socket.io` to the server on `:3000`).

## Architecture

**Server-authoritative real-time card game**, organized as an **npm workspaces monorepo**: clients send intents and render the state received from the server.

```
packages/
  shared/   # @cacarioca/shared — types and zod contracts used by server and client (reuses engine types)
  engine/   # @cacarioca/engine — game rules; pure code, no Node or DOM types
  server/   # @cacarioca/server — Express + Socket.IO
  client/   # @cacarioca/client — Svelte 5 + Vite, no game rules
e2e/        # @cacarioca/e2e — Socket.IO test clients and Playwright browser tests against the server build
```

All game rules live only in `packages/engine`. The client never decides rules. Full description (packages, Socket.IO contract, client, tests, CI) in `docs/ARQUITECTURA.md`. The Carioca rules are planned in `agent-docs/tickets/`; the engine is complete (deal, combinations, turn, scoring, 9 rounds including the 13-card escala sucia and escala real) and the client table plays it.

- **Engine:** pure reducer `aplicar(estado, jugadorId, accion) → { estado, eventos }`; `vistaPara` builds each player's view; `accionAutomatica` plays for whoever runs out of time.
- **Server:** rooms in memory (`src/salas/registro.ts`, synchronous) and Socket.IO handlers (`src/salas/sockets.ts`) that validate every client event with the zod schemas of `shared`. Room options (turn time), chat and rematch votes live in the room.
- **Client:** `EstadoSala` and `EstadoPartida` are Svelte 5 rune classes over the socket; the table applies each server view as it arrives and animates cards with Svelte transitions (disabled under reduced motion).

### Cross-package imports

Each library package exports a `source` condition pointing to `src/index.ts`. TypeScript (`customConditions`), Vite/Vitest (`resolve.conditions`) and tsx (`--conditions=source`) use it, so dev, test and typecheck never need a compiled build. `tsconfig.build.json` overrides the condition and consumes `dist`, which is why `build` runs in order engine → shared → server → client.

### Testing

Vitest with `test.projects` (one project per package). The client uses jsdom and @testing-library/svelte.

`e2e/` has its own Vitest config, outside `npm test`: a global setup starts `packages/server/dist/index.js` on a free port, and each test client only sees what it receives over the network. `e2e/navegador/` holds Playwright tests (Chromium only, `playwright.config.ts`); its `webServer` starts the same build, which also serves the client, on port 3100. `npm run test:e2e` runs both; `test:red` and `test:navegador` run one each. Locally, install the browser once with `npx playwright install chromium`. CI runs it in the `e2e` job after `calidad`.

### Conventions

- Strict TypeScript (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`).
- Comments only describe what the code does; no references to tickets.
- Planning docs live in `agent-docs/tickets/`.
