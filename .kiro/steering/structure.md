# Project Structure

## Current State
The project is in early bootstrapping — only root-level config files exist. Source structure should be established as development begins.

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

## Coordinate convention
- Units are metres. (0,0) is the bottom-left corner of the lot as drawn on the page.
- x increases to the right of the page and y increases up the page. Left, right, up and down always mean the page, never the compass.
- `northAngle` says where north is: the number of degrees you turn clockwise from the top of the page to face true north. 0 means the top of the page is north, 90 means north is to the right of the page, and 180 means north is at the bottom.
- To place something by compass direction, first use `northAngle` to work out which side of the page that direction is. For example, with `northAngle` 90, north is the right side, east is the bottom, south is the left side and west is the top.
- The canvas must flip y when drawing (screen y increases downward).
