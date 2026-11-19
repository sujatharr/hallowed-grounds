# Tech Stack

## Runtime & Language
- **JavaScript / TypeScript** (Node.js ecosystem, inferred from `.gitignore` patterns)
- Exact framework TBD — `.gitignore` covers Next.js, Vite, Astro, SvelteKit, and Nuxt, indicating the framework choice is not yet finalized

## Package Manager
- **pnpm** preferred (`.pnpm-store` in `.gitignore`); npm and yarn also covered

## AI / MCP Layer
- **Model Context Protocol (MCP)** — core architecture for wiring AI tools together (plant data lookups, climate queries, sun simulation, CAD suggestions)

## Likely Supporting Libraries (to be confirmed as project grows)
- A spatial/canvas library for the CAD editor (e.g., Fabric.js, Konva, or a WebGL approach)
- A mapping/GIS library for climate overlays (e.g., Leaflet, MapLibre, or Mapbox GL)
- A plant database API or local dataset
- Animation library for the "wilting" UI effects

## Common Commands
> Update this section once `package.json` is in place.

```bash
# Install dependencies
pnpm install

# Start dev server
pnpm dev

# Build for production
pnpm build

# Run tests
pnpm test

# Type-check
pnpm typecheck
```

## Environment Variables
- Copy `.env.example` to `.env` for local configuration (`.env` and `.env.*` are gitignored; `.env.example` is committed)
