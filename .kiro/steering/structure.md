# Project Structure

## Current State
The backend lives in `backend/`. The web app lives in `frontend/` (see Frontend layout below). The root-level `src/` structure under Recommended Structure is still aspirational.

## Root Layout
```
hallowed-grounds/
├── .gitignore          # Node/JS ecosystem ignores (Next, Vite, Astro, pnpm, etc.)
├── .kiro/
│   └── steering/       # AI assistant context files (this folder)
├── LICENSE
└── README.md
```

## Recommended Structure (to be created)
```
hallowed-grounds/
├── src/
│   ├── app/            # App entry point, routing, layouts
│   ├── components/     # Shared UI components
│   ├── features/       # Feature-scoped modules
│   │   ├── editor/     # CAD yard layout editor
│   │   ├── plants/     # Plant database, search, detail views
│   │   ├── climate/    # Climate zone maps and overlays
│   │   └── simulation/ # Sun/shade simulation engine
│   ├── mcp/            # MCP tool definitions and server config
│   ├── lib/            # Utility functions, API clients
│   └── styles/         # Global styles and theme tokens
├── public/             # Static assets
├── data/               # Seed data (plant DB, climate zones)
├── tests/              # Test files
└── package.json
```

## Conventions (establish early)
- Feature code lives in `src/features/<feature-name>/` — co-locate components, hooks, types, and tests per feature
- MCP tools are defined in `src/mcp/` and registered centrally
- Shared UI primitives go in `src/components/`, not in feature folders
- Data files committed to `data/` should be static/seed only — runtime data fetched via API or MCP
- Avoid committing secrets; use `.env.example` to document required variables

## Frontend layout (`frontend/`)
The web app lives in `frontend/` with its own `package.json`. It is organised by concern, not by `features/`. Later specs add folders or files here and follow the same split.
```
frontend/
├── package.json        # scripts: dev, build, test, typecheck
├── vite.config.ts      # proxies /api to http://localhost:3000
├── index.html
└── src/
    ├── main.tsx
    ├── App.tsx         # layout and top-level state (current design, summaries)
    ├── styles/
    │   └── theme.css   # the only place colours, fonts and spacing are defined (CSS variables on :root)
    ├── api/            # Api_Client, ApiError, and types.ts (the frontend's own copy of the backend wire types)
    ├── plan/           # plan view: pure transform.ts and scaleBar.ts, PlanView.tsx (SVG)
    ├── chat/           # chat panel: pure conversation.ts reducer, useChat.ts, ChatPanel.tsx
    ├── header/         # header: DesignSelector, NewDesignForm, pure validation.ts
    └── test/
        └── setup.ts    # Vitest and React Testing Library setup
```

Frontend conventions:
- Folders are named for a concern (`api`, `plan`, `chat`, `header`). Put a new concern in its own folder, for example `src/plants/` or `src/sun/`.
- Keep pure logic (transform, reducers, validators) in plain `.ts` files with no React, separate from components and hooks. Pure files get unit and property tests.
- Tests sit next to the file they test (`transform.test.ts`, `conversation.test.ts`).
- The frontend talks only to the backend `/api` endpoints, using relative paths.
- The frontend never imports from outside `frontend/`. It keeps its own copy of the backend types in `src/api/types.ts`, with a comment naming the source files (`src/types.ts` and `backend/src/agent/types.ts`).
- All colours, fonts and spacing are CSS variables defined in `styles/theme.css`. Other stylesheets and components use `var(--name)` only. The one exception is the 800 px breakpoint in media queries.
- Chat requests are tagged with a conversation counter that increments on every conversation reset (design switch or new design). A response with a stale tag is discarded. Do not compare design ids for this.
## Coordinate convention
- Units are metres. (0,0) is the bottom-left corner of the lot as drawn on the page.
- x increases to the right of the page and y increases up the page. Left, right, up and down always mean the page, never the compass.
- `northAngle` says where north is: the number of degrees you turn clockwise from the top of the page to face true north. 0 means the top of the page is north, 90 means north is to the right of the page, and 180 means north is at the bottom.
- To place something by compass direction, first use `northAngle` to work out which side of the page that direction is. For example, with `northAngle` 90, north is the right side, east is the bottom, south is the left side and west is the top.
- The canvas must flip y when drawing (screen y increases downward).
