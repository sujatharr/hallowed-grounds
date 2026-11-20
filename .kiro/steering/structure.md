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
- Units are metres. (0,0) is the lot's south-west corner as drawn.
- x increases to the right (plan east), y increases up (plan north).
- `northAngle` is degrees clockwise from plan-up to true north (0 = plan-up is true north).
- The canvas must flip y when drawing (screen y increases downward).
