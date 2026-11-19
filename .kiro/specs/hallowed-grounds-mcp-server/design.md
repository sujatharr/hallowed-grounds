# Design Document

## Overview

Hallowed Grounds MCP Server is a TypeScript MCP server that exposes yard design management over stdio. It offers four tools (`get_design`, `create_design`, `add_bed`, `remove_item`) and a `design://{id}` resource. Designs are stored as one JSON file each in a local data folder (`./data` by default).

Key design decisions:

- **Official SDK, stdio only.** The server uses `@modelcontextprotocol/sdk` (`McpServer` plus `StdioServerTransport`). Tool inputs are declared with `zod` schemas, which the SDK uses for protocol-level validation. A separate Validator module performs the field-level checks required by Requirement 8, so error messages name the field and violated constraint.
- **Pure core, thin shell.** Validation, geometry, and design mutations are pure functions over plain data. File I/O lives in a single `DesignStore`. This keeps the logic property-testable with fast-check and without touching the filesystem.
- **Robust geometry via a library.** Containment and overlap use `polygon-clipping` (Martinez-Rueda boolean operations) instead of hand-written code. Containment is defined as `area(bed − lot) == 0` and overlap as `area(bed ∩ structure) > 0`, within a small epsilon. This gives the closed-polygon semantics of Requirement 5.7: touching boundaries are allowed, shared edges do not count as overlap.
- **Tool failures are results, not protocol errors.** Every tool returns a JSON envelope `{ result }`, `{ error: { field?, message } }`, or `{ warning }`. The MCP `isError` flag is set for errors and warnings that reject the operation. This satisfies Requirement 8.4 (never an empty body).
- **stdout is reserved for JSON-RPC.** All logging goes through a `log()` helper writing to `stderr`.

Research notes (sources are paraphrased):

- The MCP TypeScript SDK provides `McpServer.registerTool`, `registerResource` with `ResourceTemplate` (supports a `list` callback), and `StdioServerTransport` ([MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)).
- The MCP specification defines a resource-not-found JSON-RPC error code of `-32002` ([MCP resources spec](https://modelcontextprotocol.io/specification/2025-06-18/server/resources)). The server throws `McpError(-32002, ...)` for Requirement 7.3.
- stdio servers must not write non-protocol data to stdout ([MCP transports spec](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)).
- `polygon-clipping` implements intersection, union, difference, and XOR on polygons, handling degenerate and touching cases ([polygon-clipping](https://github.com/mfogel/polygon-clipping)).

## Architecture

```mermaid
flowchart TD
    Client[MCP Client e.g. Kiro] <-- stdin/stdout JSON-RPC --> Transport[StdioServerTransport]
    Transport --> Server[McpServer]
    Server --> Tools[Tool Handlers]
    Server --> Res[Resource Handlers]
    Tools --> Validator
    Tools --> Geometry[Geometry Engine]
    Tools --> Ops[Design Operations - pure]
    Tools --> Store[DesignStore]
    Res --> Store
    Store --> FS[(data/{id}.json)]
```

Request flow for a mutating tool (`add_bed`):

```mermaid
sequenceDiagram
    participant C as Client
    participant H as add_bed handler
    participant V as Validator
    participant S as DesignStore
    participant G as Geometry Engine
    C->>H: call add_bed(args)
    H->>V: validateAddBed(args)
    V-->>H: ok or field error
    H->>S: load(design_id)
    S-->>H: Design or not found / corrupt
    H->>H: name uniqueness check
    H->>G: containedIn(lot), overlaps(structures)
    G-->>H: geometry verdict
    H->>S: save(updated design)
    S-->>H: ok or write error
    H-->>C: { result: design } or { error } or { warning }
```

Check order for `add_bed`: input validation, design lookup, duplicate name, lot containment, structure overlap, persist. Validation always runs before any I/O (Requirement 8.1, 8.2).

Proposed layout:

```
src/
  index.ts            # entry: builds server, connects stdio
  server.ts           # registers tools and resources
  types.ts            # Design, Bed, Structure, PlantPlacement, Point
  schema.ts           # zod schemas for stored Design
  validator.ts        # per-tool input validation
  geometry.ts         # Geometry Engine
  operations.ts       # pure: createDesign, addBed, removeItem
  store.ts            # DesignStore (fs persistence)
  response.ts         # envelope helpers
  log.ts              # stderr logger
test/
  *.test.ts           # vitest unit and fast-check property tests
```

Runtime: Node 20+, ESM, `vitest` for tests, `fast-check` for property tests.

## Components and Interfaces

### Types

```ts
type Point = [number, number];             // metres
type Surface = 'lawn' | 'mulch' | 'gravel';
type StructureType = 'house' | 'shed' | 'fence';

interface Bed { id: string; name: string; polygon: Point[]; surface: Surface }
interface Structure { id: string; name: string; type: StructureType; polygon: Point[] }
interface PlantPlacement {
  id: string; plantId: string; bedId: string;
  position: Point; spread: number;          // 0.01..150
}
interface Design {
  id: string; name: string; postcode: string; northAngle: number; // 0..359
  lotBoundary: Point[]; structures: Structure[];
  beds: Bed[]; plantPlacements: PlantPlacement[];
}
```

Polygons are stored as open rings (first point not repeated). The Geometry Engine closes rings internally, and accepts an input whose last point equals its first by dropping the duplicate, which gives the closed-polygon semantics of Requirement 5.7.

### Response envelope

```ts
type ToolOutput =
  | { result: Design }
  | { error: { field?: string; message: string } }
  | { warning: string };   // at most 200 chars; operation rejected
```

`response.ts` serializes the envelope into an MCP `content: [{ type: 'text', text: JSON }]` block. `isError` is true for `error` and `warning`. An envelope without `result`, `error`, or `warning` cannot be constructed through the helpers.

### Validator

```ts
validateGetDesign(args: unknown): ValidationResult<{ designId: string }>
validateCreateDesign(args: unknown): ValidationResult<{ name: string; postcode: string; lotBoundary: Point[] }>
validateAddBed(args: unknown): ValidationResult<{ designId: string; name: string; polygon: Point[]; surface: Surface }>
validateRemoveItem(args: unknown): ValidationResult<{ designId: string; itemId: string }>
```

`ValidationResult` is `{ ok: true, value } | { ok: false, error: { field, message } }`. The first violated field is reported. Rules:

| Field | Rule |
| --- | --- |
| `design_id`, `item_id` | string, not whitespace-only |
| `name` (create) | non-empty string |
| `name` (add_bed) | string of 1 to 100 characters |
| `postcode` | matches `/^[0-9]{4}$/` |
| `lot_boundary` | array of 3 to 10,000 points, each a pair of finite numbers; invalid point reported by index (e.g. `lot_boundary[3]`) |
| `polygon` | array of 3 to 1000 points, each a pair of finite numbers |
| `surface` | one of `lawn`, `mulch`, `gravel`; message lists accepted values |

The SDK-level zod input schema is deliberately permissive (`z.unknown()` per field) so malformed input reaches the Validator and produces the structured error, rather than a generic protocol error.

### Geometry Engine

```ts
containedIn(inner: Point[], outer: Point[]): boolean   // inner within or touching outer
sharesInterior(a: Point[], b: Point[]): boolean        // intersection area > epsilon
```

- `containedIn`: `area(difference(inner, outer)) <= EPS` and the inner polygon has positive area.
- `sharesInterior`: `area(intersection(a, b)) > EPS`.
- `EPS = 1e-9` m². Areas are computed with the shoelace formula over the polygon-clipping output.
- Self-intersecting or zero-area bed polygons are treated as having no interior and are rejected as not contained, so a degenerate bed never enters the design.

### Design Operations (pure)

```ts
createDesign(input, newId): Design
addBed(design, input, newId): { design: Design } | { error } | { warning }
removeItem(design, itemId): { design: Design } | { error }
```

`removeItem` checks Beds first. Removing a Bed also drops every placement with a matching `bedId` in a single new object, so the result is atomic from the caller's perspective. IDs come from `crypto.randomUUID()` (UUID v4), which satisfies Requirement 1.5.

### DesignStore

```ts
class DesignStore {
  constructor(dataDir = './data')
  init(): Promise<void>                       // mkdir -p
  load(id: string): Promise<LoadResult>       // ok | not_found | corrupt
  save(design: Design): Promise<SaveResult>   // ok | write_error(message)
  listIds(): Promise<string[]>
}
```

- `save` writes to `{id}.json.tmp` and then renames to `{id}.json`, so a failed write cannot leave a half-written design. The write completes before the tool returns (Requirement 2.3).
- `load` distinguishes: file missing or unreadable returns `not_found`; JSON parse failure or zod schema failure returns `corrupt`. A corrupt file is never rewritten (Requirement 2.6).
- The design ID is checked against `/^[A-Za-z0-9-]+$/` before building a path, so `design_id` cannot traverse outside the data folder. An ID failing this check is reported as not found.
- `listIds` reads `*.json` names in the data directory.

### MCP Tools

| Tool | Input | Success output |
| --- | --- | --- |
| `get_design` | `design_id` | `{ result: Design }` |
| `create_design` | `name`, `postcode`, `lot_boundary` | `{ result: Design }` |
| `add_bed` | `design_id`, `name`, `polygon`, `surface` | `{ result: Design }` |
| `remove_item` | `design_id`, `item_id` | `{ result: Design }` |

Serialized `Design` JSON uses the field names `id`, `name`, `postcode`, `northAngle`, `lotBoundary`, `structures`, `beds`, `plantPlacements`.

Warning messages (at most 200 characters; names are truncated with an ellipsis if needed):

- `Bed extends outside the lot boundary; bed not added.`
- `Bed overlaps structure "<name>"; bed not added.`

### MCP Resource

`design://{id}` is registered with a `ResourceTemplate` whose `list` callback returns `store.listIds()` mapped to `design://{id}` URIs. Because the list is computed from disk on every request, newly created designs appear immediately (Requirement 7.5). Reading returns `{ uri, mimeType: 'application/json', text: JSON.stringify(design) }`. A missing design throws `McpError(-32002, 'Resource not found')`. After `create_design`, the server also calls `server.sendResourceListChanged()` so subscribed clients refresh.

## Data Models

### Stored file format

One file per design, `data/{design_id}.json`, containing the `Design` object above, pretty-printed with 2-space indentation. Example:

```json
{
  "id": "6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11",
  "name": "Back yard",
  "postcode": "0800",
  "northAngle": 0,
  "lotBoundary": [[0,0],[20,0],[20,15],[0,15]],
  "structures": [],
  "beds": [
    { "id": "…", "name": "Herb bed", "polygon": [[1,1],[4,1],[4,3],[1,3]], "surface": "mulch" }
  ],
  "plantPlacements": []
}
```

### Stored-design schema (zod)

- `id`, `name`: non-empty strings; `postcode`: `/^[0-9]{4}$/`; `northAngle`: number from 0 to 359.
- `lotBoundary`: 3 or more finite point pairs.
- `structures[]`: `id`, `name`, `type` in `house|shed|fence`, `polygon` of 3 or more points.
- `beds[]`: `id`, `name`, `polygon` of 3 or more points, `surface` in `lawn|mulch|gravel`.
- `plantPlacements[]`: `id`, `plantId`, `bedId`, `position` point, `spread` from 0.01 to 150 inclusive. A placement whose `bedId` is not in `beds` fails validation.
- ID uniqueness across structures, beds, and placements is checked after parsing.

The schema is stricter than the tool input limits only in what it must be (it does not repeat the upper point limits, so files stay readable if limits change).

### Design decisions

- **JSON files, atomic rename.** Meets the no-database requirement and prevents torn writes.
- **Names unique per design for beds only.** Matches Requirement 5.9; structures have no tool in this version.
- **Warnings reject the operation.** Requirement 5.4 and 5.5 say the bed is not added, so warnings are non-mutating and the file is untouched.
- **No concurrency control.** The server is single-process over stdio and handlers run one at a time per design; a per-design promise queue in the store serializes load-modify-save sequences.

## Correctness Properties

A *property* is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.

After reflection on the prework, round-trip, blank-ID, and invalid-input criteria across tools were merged into shared properties. Criteria classified as example, smoke, or integration (file naming, startup directory creation, stdout cleanliness, resource MIME type, README content, unknown-design errors) are covered in the Testing Strategy instead.

### Property 1: Design serialization round trip

For any valid Design, serializing it to JSON, parsing it, and validating it against the stored-design schema produces an object with identical id, name, postcode, northAngle, lotBoundary, structures, beds, and plantPlacements. Saving it with `DesignStore.save` and then calling `load` returns an equal Design.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 2.3, 2.5, 3.1, 10.5**

### Property 2: Schema accepts exactly the valid entity ranges

For any Bed, Structure, or Plant_Placement, schema validation accepts it if and only if its surface or type is in the allowed set, its polygon has at least 3 finite points, its spread is within 0.01 to 150 inclusive, and the design's northAngle is within 0 to 359 inclusive.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4**

### Property 3: Generated IDs are unique

For any sequence of `create_design` and successful `add_bed` calls, all IDs across all designs and their beds are pairwise distinct.

**Validates: Requirements 1.5**

### Property 4: Corrupt files are rejected and left unchanged

For any file content that is not valid JSON or does not satisfy the stored-design schema, `get_design` returns a corrupt-file error and the file's bytes after the call are identical to before.

**Validates: Requirements 2.5, 2.6**

### Property 5: Blank or non-string IDs are rejected

For any value of `design_id` (or `item_id`) that is missing, not a string, or a whitespace-only string, `get_design`, `add_bed`, and `remove_item` return an error naming that field, and the store is unchanged.

**Validates: Requirements 3.2, 6.5, 6.6**

### Property 6: create_design produces a fresh empty design

For any valid name, postcode, and lot boundary, `create_design` returns a Design with those values, a new unique ID, northAngle 0, and empty structures, beds, and plantPlacements. A subsequent `get_design` with that ID returns an equal Design.

**Validates: Requirements 4.1, 3.1, 2.3**

### Property 7: Invalid input is rejected with the field name and no side effects

For any tool call whose input violates a field constraint (empty `name`; `postcode` not exactly four ASCII digits; `lot_boundary` or `polygon` point count out of range; a non-finite coordinate; `surface` outside the allowed set; `add_bed` name over 100 characters), the tool returns an error naming the violated field (and the point index for coordinate errors), and the data folder is unchanged.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5, 5.2, 5.3, 5.8, 8.1, 8.2**

### Property 8: Beds inside the lot are added and persisted

For any valid Design with a lot boundary and any valid bed polygon that lies entirely within or touching the lot boundary, does not share interior area with any structure, and has a name not used by an existing bed, `add_bed` returns a Design containing a Bed with a new ID and the given name, polygon, and surface. Loading the Design from disk yields the same result.

**Validates: Requirements 5.1, 5.7, 2.3, 10.2**

### Property 9: Beds that violate geometry rules are rejected with a bounded warning

For any bed polygon that is not contained in the lot boundary (including any polygon with no interior area intersecting the lot), or that shares interior area with a structure, `add_bed` returns a warning (naming the rule, and the structure name for overlap), does not add the Bed, leaves the stored Design unchanged, and the warning is at most 200 characters.

**Validates: Requirements 5.4, 5.5, 8.3, 10.4**

### Property 10: Duplicate bed names are rejected

For any Design containing a bed with name N, `add_bed` with name N returns an error and leaves the Design unchanged.

**Validates: Requirements 5.9**

### Property 11: Closed-ring representation does not change geometry verdicts

For any polygon pair, the Geometry Engine returns the same containment and overlap results whether a polygon is given as an open ring or with its first point repeated at the end. Polygons that only touch along an edge or at a point do not share interior area.

**Validates: Requirements 5.7**

### Property 12: Removing a bed cascades to its placements

For any Design and any Bed in it, `remove_item` with that bed's ID returns a Design with no bed having that ID and no placement whose bedId equals it, while all other beds and placements are unchanged. A subsequent `get_design` returns the same Design.

**Validates: Requirements 6.1, 10.3**

### Property 13: Removing a placement removes only that placement

For any Design and any Plant_Placement in it, `remove_item` with that placement's ID returns a Design without that placement and with all other items unchanged. A subsequent `get_design` returns the same Design.

**Validates: Requirements 6.2, 10.3**

### Property 14: Unknown item IDs leave the design unchanged

For any Design and any item ID that matches no bed or placement, `remove_item` returns an item-not-found error and the stored Design is unchanged.

**Validates: Requirements 6.4**

### Property 15: Resource list matches stored designs

For any set of designs created through `create_design`, the resource list contains exactly the URIs `design://{id}` for each stored design, and reading each URI returns JSON equal to the corresponding Design.

**Validates: Requirements 7.1, 7.2, 7.4, 7.5**

### Property 16: Every tool response carries a result, error, or warning

For any tool call with any input (valid, invalid, or referencing a missing design), the response body is non-empty and parses to an envelope containing at least one of `result`, `error`, or `warning`.

**Validates: Requirements 8.4**

## Error Handling

| Condition | Response |
| --- | --- |
| Input validation failure | `{ error: { field, message } }`, `isError: true`; no I/O performed |
| Design file missing or unreadable | `{ error: { message: "Design not found" } }` |
| Design file corrupt or schema-invalid | `{ error: { message: "Design file is corrupt or invalid" } }`; file untouched |
| Duplicate bed name | `{ error: { field: "name", message } }` |
| Bed outside lot / overlapping structure | `{ warning }` (at most 200 chars); design not modified |
| Item not found | `{ error: { message: "Item not found" } }` |
| Write failure | `{ error: { message: "Failed to save design: <reason>" } }`; temp file removed on a best-effort basis |
| Resource not found | `McpError` code `-32002` |
| Unexpected exception | caught in the handler wrapper, logged to stderr, returned as `{ error: { message: "Internal error" } }` |

Error messages never include absolute filesystem paths. Warning strings are built through a helper that truncates to 200 characters.

## Testing Strategy

Property-based testing applies here because the core logic (validation, geometry, design operations, serialization) is pure or in-memory with clear input/output behavior. The I/O layer is tested with examples and temp directories.

**Tooling:** `vitest` as the runner and `fast-check` as the property-based testing library. Properties are not implemented from scratch.

**Property tests**

- Each correctness property above is implemented as a single `fast-check` property test.
- Each runs at least 100 iterations (`{ numRuns: 100 }` or higher).
- Each test carries a comment tag in the format **Feature: hallowed-grounds-mcp-server, Property {number}: {property_text}**.
- Store-backed properties use a fresh temp directory per run (`fs.mkdtemp`), created in `beforeEach` or inside the property for isolation.
- Generators:
  - Convex valid polygons: axis-aligned rectangles and regular polygons with random centre and radius, with integer or one-decimal coordinates to avoid floating-point edge noise.
  - Bed inside lot: generate a lot rectangle, then a bed rectangle whose bounds are chosen within it (including touching edges).
  - Bed with no interior inside the lot: rectangles whose bounds are strictly beyond one lot edge, or only touching it along an edge or at a point.
  - Strings: whitespace-only, empty, 101-character, and arbitrary unicode names; postcodes from `fc.string()` filtered against the four-digit pattern, plus four-digit strings with leading zeros.
  - Non-finite coordinates: `NaN`, `Infinity`, `-Infinity`, and non-numbers inserted at a random index.
  - Corrupt file content: arbitrary strings and random JSON values that fail the schema.
- Property 9's "no interior area intersecting the lot" case covers Requirement 10.4.

**Unit tests (examples and edge cases)**

- `get_design`, `create_design`, `add_bed`, `remove_item`: at least one success path and every documented error and warning path per tool (Requirement 10.1).
- Boundary counts: lot boundary with 2, 3, 10,000, and 10,001 points; bed polygon with 2, 3, 1000, and 1001 points; bed name of 0, 1, 100, and 101 characters.
- Unknown `design_id` returns not-found, including when `item_id` is also unknown (Requirement 6.3).
- Postcode `"0800"` keeps its leading zero through create, save, and load.
- Structure overlap warning names the structure; touching-only bed is accepted.
- Write failure (mocked `fs.rename` rejecting) returns a human-readable error and leaves the existing file intact.
- Resource read returns MIME type `application/json`; missing design raises code `-32002`.
- File naming: a created design exists at `{data}/{id}.json`.

**Integration and smoke tests**

- Start the built server as a child process with a temp working directory and the MCP SDK client over stdio: verify `./data` is created at startup, the tool list contains the four tools, and the `design://` resource template is advertised (Requirements 2.2, 9.1, 9.2).
- Collect all stdout from the child process during a create/get/add/remove session and assert every line is a JSON-RPC message, with diagnostics only on stderr (Requirement 9.3).
- README check: contains a "Connecting to Kiro" section with a JSON block including `command`, `args`, and transport fields; documents `npm run build` and `npm start`; lists all four tools and the resource; states stdio transport with no port required (Requirement 11).

**Scripts:** `npm test` runs `vitest --run` (single execution, no watch mode).
