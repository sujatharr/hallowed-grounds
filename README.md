# Hallowed Grounds

**Your yard, designed.** An AI groundskeeper that designs yards that survive: sun simulation, plant data and a 2D/3D planner stitched together via MCP, in a haunted UI where doomed plants wilt before you buy them.

Built for **Kiroween 2026** (Frankenstein category) with [Kiro](https://kiro.dev).

- **Live demo:** https://dr1eyzjr9dugt.cloudfront.net/ (viewing is open; chatting and editing need the judges' access code)
- **Video:** [YouTube link]

## What it does

- **Reads your real site.** Describe your block (house, garage, pool, trees to keep, windows) and it draws the plan to scale. A sun engine computes summer and winter sun hours across the whole lot from your postcode, shown as a sun map.
- **Talks like a designer.** Give a brief in plain words. It reads the sun for each area, offers styles that suit it (Cottage, Japanese calm, Mediterranean herb, Tropical resort, Coastal, Modern native) and asks before changing anything.
- **Builds a whole-yard draft.** Spots are chosen in code (the patio goes where the winter sun is), plants come from a catalogue of 55 Brisbane-checked plants, and beds are filled to a natural count. Your original design is never touched: everything goes into a draft.
- **Won't plant something that will die.** The layout tool rejects plants that would scorch or sulk in a bed. Name one yourself and it explains why, in sun hours, offers plants that fit, and plants yours only if you confirm.
- **Shows it in 3D.** Hero view, the view from a bedroom window, summer and winter shadows, louvred roofs that open and close.
- **Haunted mode.** Night theme plus Pets: skulls on plants toxic to pets (checked against the ASPCA list), ghosts for too little sun, wilting for too much.

## Project structure

```
.
├── src/            MCP server: designs, sun engine, plant catalogue, styles, 25 garden tools
│                   (get_sun_map, find_spot, suggest_plants, apply_layout, check_design, ...)
├── backend/        Node + Hono API: Claude agent loop over the MCP tools, demo protection
│   ├── src/        routes, agent loop, system prompt (designer rules), Claude client
│   ├── test/       backend tests
│   └── evals.md    hand-run evaluations of the designer against a real model
├── frontend/       React app: 2D plan (SVG), 3D view (Three.js), chat, warnings, shopping list
├── docs/           fixtures (My yard demo design), spec prompts, notes
├── data/           saved designs (not in git)
├── .kiro/
│   ├── specs/      every feature's requirements, design and tasks, written with Kiro
│   └── steering/   standing rules for Kiro: visual style, safety, how to run
└── KIRO_NOTES.md   decisions and test changes Kiro recorded while building
```

How a chat request flows:

```
Browser  ->  backend /api/chat  ->  Claude (agent loop)  ->  MCP server tools  ->  design files
                 |                                               |
                 +-- access code, rate limits, design-id guard   +-- sun maps, plant fit, layout checks
```

The model chooses what to do; the tools decide what is allowed. Sun hours, plant fit, spot sizes and the pool clear zone are calculated in code, not by the model.

## Running it locally

Requires Node 20 or later and an Anthropic API key.

```bash
# 1. MCP server (repo root)
npm ci
npm run build

# 2. Frontend
cd frontend
npm ci
npm run build
cd ..

# 3. Backend
cd backend
npm ci
cp .env.example .env      # then set ANTHROPIC_API_KEY (and the model) in .env
npm run build
npm start                 # http://localhost:3000
```

Check `frontend/package.json` for the dev-server script if you want hot reload while editing the frontend.

Useful settings in `backend/.env` (see `.env.example` for all of them):

| Setting | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Your key. Never commit it. |
| `DEMO_ACCESS_CODE` | Required for chat and edits when set. Required when `NODE_ENV=production`. |
| `DEMO_SEED` | `true` restores the My yard demo design at startup and deletes old visitor drafts. |
| `CHAT_RATE_PER_HOUR`, `CHAT_DAILY_CAP` | Limits that protect the API budget. |
| `MAX_AGENT_ROUNDS` | Most tool rounds per chat request (default 30). |

To try the demo yard locally, copy `docs/my-yard.design.json` to `data/00000000-0000-4000-8000-000000000000.json`, or set `DEMO_SEED=true`.

## Tests

Each package has its own suite (about 4,000 tests in total, including property-based tests with fast-check):

```bash
npm test                        # root: MCP server
cd backend && npm test && npm run typecheck
cd frontend && npm test && npm run typecheck
```

`backend/evals.md` holds hand-run cases that test the designer's behaviour against a real model (for example: a whole-yard design finishes in one request; a plant that won't thrive is explained before it is planted).

## How it was built with Kiro

Every feature started as a Kiro spec (requirements, then design, then tasks), reviewed before any code existed. Steering files set the visual style and safety rules (Kiro never reads `.env` files, never runs git, and only runs tests, typecheck and build). Tasks were run tests-first, goldens were never regenerated, and Kiro was told to stop and ask instead of weakening a test, which it did several times. The specs are in `.kiro/specs/`. The full story is in the Devpost write-up.

## Notes

- Sun hours are approximate: the location comes from the postcode's state capital.
- Pet-toxicity data is checked against the ASPCA list; "not listed" means check with your vet.
- Plant advice is general guidance for Brisbane conditions, not professional horticultural advice.

## License

[MIT](LICENSE)