# Design Document

## Overview

Hallowed Grounds MCP Server is a TypeScript MCP server that exposes yard design management over stdio. It offers five tools (`get_design`, `create_design`, `add_bed`, `remove_item`, `list_designs`) and a `design://{id}` resource. Designs are stored as one JSON file each in a local data folder (`./data` by default).

Key design decisions:

- **Official SDK, stdio only.** The server uses `@modelcontextprotocol/sdk` (`McpServer` plus `StdioServerTransport`). Tool inputs are declared with `zod` schemas, which the SDK uses for protocol-level validation. A separate Validator module performs the field-level checks required by Requirement 8, so error messages name the field and violated constraint.
- **Pure core, thin shell.** Validation, geometry, and design mutations are pure functions over plain data. All `add_bed` and `remove_item` business rules (duplicate name, lot containment with overshoot, structure overlap, bed overlap, item lookup, cascade removal) live in `operations.ts`. Tool handlers only validate input, load, call a pure operation, save, and format the response. File I/O lives in a single `DesignStore`. This keeps the logic property-testable with fast-check and without touching the filesystem.
- **Design IDs are validated before any file access.** The server generates every Design ID with `crypto.randomUUID()` (lowercase UUID v4). Any client-supplied design ID must match `DESIGN_ID_PATTERN` before a file path is built. The check is made in the Validator (tools), in the resource read handler, and again inside `DesignStore` as defence in depth.
- **Robust geometry via a library.** Containment and overlap use `polygon-clipping` (Martinez-Rueda boolean operations) instead of hand-written code. Containment is defined as `area(bed − lot) == 0` and overlap as `area(bed ∩ structure) > 0`, within a small epsilon. This gives the closed-polygon semantics of Requirement 5.7: touching boundaries are allowed, shared edges do not count as overlap.
- **Tool failures are results, not protocol errors.** Every tool returns an MCP `CallToolResult`. A rejection of any kind (validation, not found, corrupt file, duplicate name, containment or overlap warning, item not found, write failure) is an Error_Result: `isError: true` and one text content block holding the message. A success is a Success_Result: one text content block with the result as JSON, plus `structuredContent` with the same object, and `isError` absent. This satisfies Requirements 8.4 to 8.8.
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
    Validator --> Ids[ids.ts: isValidDesignId]
    Tools --> Ops[Design Operations - pure, all business rules]
    Ops --> Geometry[Geometry Engine]
    Ops --> Msgs[Warning message builders]
    Tools --> Store[DesignStore]
    Tools -->|list_designs: no validation, read-only| Store
    Tools --> Resp[response.ts: okResult / errorResult]
    Res --> Ids
    Res --> Store
    Store --> Ids
    Store --> FS[(data/{id}.json)]
```

Handlers do not call the Geometry Engine directly. They validate, load, call one pure operation, save, and format.

Request flow for a mutating tool (`add_bed`):

```mermaid
sequenceDiagram
    participant C as Client
    participant H as add_bed handler
    participant V as Validator
    participant S as DesignStore
    participant O as operations.addBed (pure)
    participant G as Geometry Engine
    C->>H: call add_bed(args)
    H->>V: validateAddBed(args) (includes design ID pattern)
    V-->>H: ok or field error
    H->>S: load(design_id)
    S-->>H: Design or not found / corrupt
    H->>O: addBed(design, input, newId)
    O->>O: 1. duplicate name check
    O->>G: 2. containedIn(bed, lot)
    opt bed not contained in lot
        O->>G: maxOvershoot(bed, lot)
        G-->>O: { edgeIndex, distance }
    end
    O->>G: 3. sharesInterior(bed, each structure)
    O->>G: 4. sharesInterior(bed, each existing bed)
    O-->>H: { ok: true, design } or { ok: false, kind, message }
    opt ok
        H->>S: save(design)
        S-->>H: ok or write error
    end
    H-->>C: okResult(design) or errorResult(message)
```

`remove_item` follows the same shape with a simpler pure step:

```mermaid
sequenceDiagram
    participant C as Client
    participant H as remove_item handler
    participant V as Validator
    participant S as DesignStore
    participant O as operations.removeItem (pure)
    C->>H: call remove_item(args)
    H->>V: validateRemoveItem(args)
    V-->>H: ok or field error
    H->>S: load(design_id)
    S-->>H: Design or not found / corrupt
    H->>O: removeItem(design, itemId)
    O-->>H: { ok: true, design } or { ok: false, kind: 'item_not_found', message }
    opt ok
        H->>S: save(design)
    end
    H-->>C: okResult(design) or errorResult(message)
```

Handler steps for every mutating tool: validate input (including the design ID pattern), load, call the pure operation, save, format the response. The handler performs no rule checks.

Rule order inside `addBed` (fixed): duplicate name, then lot containment (on failure `maxOvershoot` supplies the edge index and distance for the warning), then structure overlap, then overlap with existing beds. The first failing rule determines the result. Validation always runs before any I/O (Requirements 8.1, 8.2, 12.2, 12.3).

Proposed layout:

```
src/
  index.ts            # entry: builds server, connects stdio
  server.ts           # registers tools (get_design, create_design, add_bed, remove_item, list_designs) and resources
  types.ts            # Design, Bed, Structure, PlantPlacement, Point
  ids.ts              # DESIGN_ID_PATTERN, isValidDesignId, newDesignId
  schema.ts           # zod schemas for stored Design
  validator.ts        # per-tool input validation
  geometry.ts         # Geometry Engine
  messages.ts         # warning/error message builders (200-char cap)
  operations.ts       # pure: createDesign, addBed, removeItem (all business rules)
  store.ts            # DesignStore (fs persistence)
  response.ts         # okResult / errorResult (CallToolResult helpers)
  log.ts              # stderr logger
test/
  *.test.ts           # vitest unit and fast-check property tests
```

Runtime: Node 20+, ESM, `vitest` for tests, `fast-check` for property tests.

## Components and Interfaces

### Types

```ts
type Point = [number, number];             // metres
type Surface = 'mulch' | 'gravel';       // areas without a bed are lawn
type StructureType = 'house' | 'shed' | 'fence';

interface Bed { id: string; name: string; polygon: Point[]; surface: Surface }
interface Structure { id: string; name: string; type: StructureType; polygon: Point[] }
interface PlantPlacement {
  id: string; plantId: string; bedId: string;
  position: Point; spread: number;          // 0.01..150
}
interface Design {
  id: string; name: string; postcode: string; northAngle: number; // 0..359, degrees clockwise from the top of the plan to true north
  lotBoundary: Point[]; structures: Structure[];
  beds: Bed[]; plantPlacements: PlantPlacement[];
}
```

Polygons are stored as open rings (first point not repeated). The Geometry Engine closes rings internally, and accepts an input whose last point equals its first by dropping the duplicate, which gives the closed-polygon semantics of Requirement 5.7.

### Tool result format

Tools return the MCP `CallToolResult` type directly. `response.ts` provides the only two constructors:

```ts
okResult(data: Design | { designs: DesignSummary[] }): CallToolResult
// { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data }
// isError is absent (never true)

errorResult(message: string): CallToolResult
// { isError: true, content: [{ type: 'text', text: message }] }
```

- Every rejection is an Error_Result: validation error, design not found, corrupt or invalid file, duplicate bed name, bed outside lot, bed overlapping a structure, bed overlapping an existing bed, item not found, and write failure (Requirement 8.5). Geometry warnings are returned as the message of an Error_Result, and the Design is left unchanged (Requirement 8.7).
- Every success is a Success_Result with both the JSON text block and `structuredContent` (Requirement 8.6). A Success_Result never sets `isError` to true (Requirement 8.8).
- Validation error messages name the field and the violated constraint, for example `Invalid design_id: must be a lowercase UUID v4` (Requirement 8.2).
- Tools are registered with an `outputSchema` describing the Design object, so the SDK checks `structuredContent` on success. Error_Results omit `structuredContent`, which the SDK accepts when `isError` is true.
- Because the handlers only call `okResult` and `errorResult`, a response with an empty body or a body that is neither result type cannot be built (Requirement 8.4).

### Validator

```ts
validateGetDesign(args: unknown): ValidationResult<{ designId: string }>
validateCreateDesign(args: unknown): ValidationResult<{ name: string; postcode: string; lotBoundary: Point[]; northAngle: number }>
validateAddBed(args: unknown): ValidationResult<{ designId: string; name: string; polygon: Point[]; surface: Surface }>
validateRemoveItem(args: unknown): ValidationResult<{ designId: string; itemId: string }>
```

`ValidationResult` is `{ ok: true, value } | { ok: false, error: { field, message } }`. The first violated field is reported. Rules:

| Field | Rule |
| --- | --- |
| `design_id` (`get_design`, `add_bed`, `remove_item`) | string matching `DESIGN_ID_PATTERN` via `isValidDesignId`; checked before any filesystem access. A missing, non-string, blank, or whitespace-only value fails the pattern too. Error: `Invalid design_id: must be a lowercase UUID v4` |
| `item_id` | string, not whitespace-only |
| `id` / `design_id` in `create_design` input | ignored; the server always generates the ID |
| `name` (create) | non-empty string |
| `name` (add_bed) | string of 1 to 100 characters |
| `postcode` | matches `/^[0-9]{4}$/` |
| `northAngle` (`create_design`, optional) | absent means 0; otherwise a finite number from 0 to 359 inclusive (not a string, not null); error names `northAngle` |
| `lot_boundary` | array of 3 to 10,000 points, each a pair of finite numbers; invalid point reported by index (e.g. `lot_boundary[3]`) |
| `polygon` | array of 3 to 1000 points, each a pair of finite numbers |
| `surface` | one of `mulch`, `gravel` (`lawn` is rejected: areas without beds are lawn); message lists accepted values |

The SDK-level zod input schema is kept deliberately permissive (`z.unknown()` per field) so malformed input reaches the Validator and comes back as an Error_Result naming the field, rather than as a generic protocol error. Output is described with an `outputSchema` (see Tool result format).

### Design ID helpers (`ids.ts`)

```ts
const DESIGN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
isValidDesignId(value: unknown): value is string   // typeof string && pattern.test(value)
newDesignId(): string                               // crypto.randomUUID()
```

The pattern has no flags and no `g` state, and is anchored, so path separators, dots, drive letters, NUL bytes, and trailing newlines cannot match. `crypto.randomUUID()` returns lowercase UUID v4, which always matches the pattern (Requirements 1.6, 12.1). `create_design` ignores any client-supplied `id` or `design_id`. The `isValidDesignId` helper is used by the Validator (tool calls), the resource read handler, and `DesignStore`.

### Geometry Engine

```ts
containedIn(inner: Point[], outer: Point[]): boolean   // inner within or touching outer
sharesInterior(a: Point[], b: Point[]): boolean        // intersection area > epsilon
maxOvershoot(inner: Point[], outer: Point[]): { edgeIndex: number; distance: number }
```

- `containedIn`: `area(difference(inner, outer)) <= EPS` and the inner polygon has positive area.
- `sharesInterior`: `area(intersection(a, b)) > EPS`.
- `EPS = 1e-9` m². Areas are computed with the shoelace formula over the polygon-clipping output.
- Self-intersecting or zero-area bed polygons are treated as having no interior and are rejected as not contained, so a degenerate bed never enters the design.
- `maxOvershoot` is called only when `containedIn` is false. It reports which lot edge the bed protrudes past the most, and by how far (Requirements 5.4, 5.10). Algorithm:
  1. Normalize the lot ring to counter-clockwise order. Edge `i` runs from `outer[i]` to `outer[(i+1) % n]`, so edge indices follow the order of the stored `lotBoundary` points, zero-based. If the ring had to be reversed, indices are mapped back to the stored order.
  2. Each edge has an outward unit normal (the right-hand side of a counter-clockwise edge). The signed distance of point `p` beyond edge `i` is `(p - a_i) · n_i`, positive on the outward side.
  3. Candidate points are the vertices of `inner` that lie outside the lot polygon (a point on the boundary counts as inside). Only these points are measured. This matters for a non-convex lot: a point can be on the outward side of an edge's infinite line yet still inside the lot, and such a point is not an overshoot.
  4. The overshoot of edge `i` is the maximum positive signed distance over the candidate points. Edges where no candidate has a positive signed distance have no overshoot (this also excludes edges the bed does not cross).
  5. The result is the edge with the greatest overshoot. Ties go to the lowest edge index. The distance is rounded to 2 decimal places (`Math.round(d * 100) / 100`) only when producing the result, never during comparison.
  - **Fallback.** If no edge has a positive overshoot, report the nearest edge instead. This happens when the bed is not contained but has no vertex outside the lot (for example, a bed that spans a notch in a non-convex lot), or when every outside vertex is outward of no edge line. In that case the candidate points are the vertices of the region `difference(inner, outer)` that are not inside the lot (so edge-crossing points are included), or the outside bed vertices if there are any. For each candidate point, find the nearest lot edge by point-to-segment distance. The result is the (edge, distance) pair with the largest such distance, ties again to the lowest index. The distance is rounded the same way and may be `0.00`.

### Design Operations (pure)

All business rules for `create_design`, `add_bed`, and `remove_item` live in `operations.ts`. The functions take and return plain data, perform no I/O, and never throw for rule violations.

```ts
type AddBedFailure = {
  ok: false;
  kind: 'duplicate_name' | 'outside_lot' | 'structure_overlap' | 'bed_overlap';
  message: string;          // at most 200 chars for outside_lot, structure_overlap and bed_overlap
};
type RemoveItemFailure = { ok: false; kind: 'item_not_found'; message: string };

createDesign(input: { name: string; postcode: string; lotBoundary: Point[]; northAngle?: number }, newId: string): Design   // northAngle defaults to 0

addBed(
  design: Design,
  input: { name: string; polygon: Point[]; surface: Surface },
  newId: string,
): { ok: true; design: Design } | AddBedFailure

removeItem(
  design: Design,
  itemId: string,
): { ok: true; design: Design } | RemoveItemFailure
```

`addBed` applies its rules in this fixed order and returns on the first failure:

1. **Duplicate name.** If any existing bed has an identical `name`, return `duplicate_name` with a message saying a bed with that name already exists in the Design.
2. **Containment.** If `containedIn(polygon, design.lotBoundary)` is false, call `maxOvershoot(polygon, design.lotBoundary)` and return `outside_lot` with the warning built by `messages.ts`.
3. **Structure overlap.** For each structure in order, if `sharesInterior(polygon, structure.polygon)` is true, return `structure_overlap` with a warning naming the first conflicting structure.
4. **Bed overlap.** For each existing bed in order, if `sharesInterior(polygon, bed.polygon)` is true, return `bed_overlap` with a warning naming the first conflicting bed. Beds that only touch along an edge or at a point are accepted, the same closed-polygon semantics used for structures.

On success it returns a new Design (the input is not mutated) with the new Bed appended, using `newId` for the bed ID.

`removeItem` checks Beds first. Removing a Bed also drops every placement with a matching `bedId` in a single new object, so the result is atomic from the caller's perspective. If `itemId` matches a placement, only that placement is removed. If it matches neither, it returns `item_not_found`.

`messages.ts` exports the warning builders used by `operations.ts` (`outsideLotWarning(edgeIndex, distance)`, `structureOverlapWarning(name)`, `bedOverlapWarning(name)`). They cap output at 200 characters; see Warning messages below.

IDs for beds come from `newDesignId()` (`crypto.randomUUID()`, UUID v4), which satisfies Requirement 1.5. `addBed` receives the ID as a parameter so tests stay deterministic.

### DesignStore

```ts
class DesignStore {
  constructor(dataDir = './data')
  init(): Promise<void>                       // mkdir -p
  load(id: string): Promise<LoadResult>       // ok | not_found | corrupt
  save(design: Design): Promise<SaveResult>   // ok | write_error(message)
  listIds(): Promise<string[]>
  listSummaries(): Promise<DesignSummary[]>   // read-only; skips unreadable/corrupt files
}

interface DesignSummary { id: string; name: string; postcode: string }
```

- `save` writes to `{id}.json.tmp` and then renames to `{id}.json`, so a failed write cannot leave a half-written design. The write completes before the tool returns (Requirement 2.3).
- `load` distinguishes: file missing or unreadable returns `not_found`; JSON parse failure or zod schema failure returns `corrupt`. A corrupt file is never rewritten (Requirement 2.6).
- **Path building guard (defence in depth).** A single private `pathFor(id)` builds every file path. It calls `isValidDesignId(id)` first and throws `InvalidDesignIdError` if the check fails, before any `fs` call. `load` catches this and returns `not_found`; `save` catches it and returns `write_error('Invalid design id')`. Neither touches the filesystem for an invalid ID. The Validator and resource handler reject bad IDs earlier, so this guard only matters if a caller skips them. File paths are therefore built only from IDs that match `DESIGN_ID_PATTERN` (Requirement 12.6).
- `listIds` returns only file names of the form `{id}.json` where `id` matches the pattern, so stray files in the data folder are never exposed as resources.
- `listIds` reads the names in the data directory and filters them as described above.
- `listSummaries` calls `listIds`, then `load`s each ID. For a `not_found` or `corrupt` result it skips that file, writes a one-line note to stderr via `log()` (the ID and reason, no absolute path), and continues, so the call never fails because of one bad file. For each valid design it returns `{ id, name, postcode }`. It performs only reads (`readdir`, `readFile`) and never writes, renames, or deletes anything in the Data_Folder (Requirements 13.4, 13.5). If the data directory itself cannot be read, `listIds` yields an empty list.

### MCP Tools

| Tool | Input | Success_Result (text JSON and `structuredContent`) | Rejection |
| --- | --- | --- | --- |
| `get_design` | `design_id` | the Design | Error_Result |
| `create_design` | `name`, `postcode`, `lot_boundary`, optional `northAngle` (any `id`/`design_id` ignored) | the new Design | Error_Result |
| `add_bed` | `design_id`, `name`, `polygon`, `surface` | the updated Design | Error_Result |
| `remove_item` | `design_id`, `item_id` | the updated Design | Error_Result |
| `list_designs` | none (any supplied arguments are ignored) | `{ designs: [{ id, name, postcode }] }`; an empty `designs` array when nothing is saved | none expected; unexpected exceptions become Error_Result `Internal error` |

`add_bed` descriptions (shown to the client and the model; behaviour is unchanged):

- Tool description: adds a garden bed to a design. If the user gives no size or position, choose a typical size for the bed's purpose, place it sensibly inside the lot, and state the chosen dimensions and position in the reply.
- `polygon`: bed outline in metres, in plan coordinates: (0,0) is the lot's bottom-left corner as drawn, x increases right, y increases up (page directions, not compass directions).
- Compass directions: left, right, up and down refer to the page, not the compass. When the user names a compass direction, use the design's `northAngle` (degrees clockwise from the top of the plan to true north) to work out which side of the page that is.
- `create_design` accepts an optional `northAngle` (0 to 359, default 0), described as degrees clockwise from the top of the plan to true north.
- Lawn: the tool and `surface` descriptions say that areas of the lot without a bed are lawn, so the client does not add lawn beds.
- `design_id`, `name` and `surface` carry one-line descriptions of the same constraints the Validator enforces.

`list_designs` details (Requirement 13):

- **Input schema.** Empty and permissive (`{}`, with extra properties not rejected), so a client that sends arguments gets the same result as one that sends none (13.1, 13.6). No Validator function is needed, and the handler never reads its arguments.
- **Output.** Registered with an `outputSchema` of `{ designs: array of { id: string, name: string, postcode: string } }`. The handler returns `okResult({ designs })`, so the text block is the same object serialized as JSON and `structuredContent` holds the object (13.2).
- **Empty list.** When no designs are saved, or every file is skipped, the result is a Success_Result with `designs: []`, not an Error_Result (13.3).
- **Annotations.** Registered with `annotations: { readOnlyHint: true, idempotentHint: true }` (13.5).
- **Data access.** The handler calls `store.listSummaries()` only. Corrupt and unreadable files are skipped and logged to stderr (13.4). The handler performs no writes, so the Data_Folder is unchanged (13.5).
- **Ordering.** Summaries follow the order returned by `listIds`; no ordering is promised to clients.

Serialized `Design` JSON uses the field names `id`, `name`, `postcode`, `northAngle`, `lotBoundary`, `structures`, `beds`, `plantPlacements`.

Warning messages are built in `messages.ts`, returned by `addBed` as the `message` of a failure, and sent by the handler as the text of an Error_Result. They are at most 200 characters; names are truncated with an ellipsis if needed:

- `Bed extends outside the lot boundary by {distance} m past lot edge {edgeIndex}; bed not added.` For example: `Bed extends outside the lot boundary by 1.25 m past lot edge 2; bed not added.` `{distance}` is formatted with `toFixed(2)` from the rounded value, and `{edgeIndex}` is the zero-based index from `maxOvershoot`. The fixed text plus two numbers is well under 200 characters. The truncation helper only shortens other descriptive text and must never cut the edge index or distance, so the edge and distance are always the leading content of the message.
- `Bed overlaps structure "<name>"; bed not added.`
- `Bed overlaps bed "<name>"; bed not added.`

### MCP Resource

`design://{id}` is registered with a `ResourceTemplate` whose `list` callback returns `store.listIds()` mapped to `design://{id}` URIs. Because the list is computed from disk on every request, newly created designs appear immediately (Requirement 7.5). The read handler first runs `isValidDesignId(id)` on the `{id}` variable. If it fails, the handler throws `McpError(-32002, 'Resource not found')` without calling the store or touching the filesystem (Requirements 12.4, 12.5). Reading a valid ID returns `{ uri, mimeType: 'application/json', text: JSON.stringify(design) }`. A missing design throws `McpError(-32002, 'Resource not found')`. After `create_design`, the server also calls `server.sendResourceListChanged()` so subscribed clients refresh.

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

- Design `id`: string matching `DESIGN_ID_PATTERN`; `name`: non-empty string; `postcode`: `/^[0-9]{4}$/`; `northAngle`: number from 0 to 359.
- `lotBoundary`: 3 or more finite point pairs.
- `structures[]`: `id`, `name`, `type` in `house|shed|fence`, `polygon` of 3 or more points.
- `beds[]`: `id`, `name`, `polygon` of 3 or more points, `surface` in `mulch|gravel`. A stored bed with any other surface, including `lawn`, makes the file corrupt.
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

For any value of `design_id` that is missing, not a string, or a blank or whitespace-only string (all of which fail `DESIGN_ID_PATTERN`), and for any such value of `item_id`, `get_design`, `add_bed`, and `remove_item` return an Error_Result naming that field, and the store is unchanged and not accessed.

**Validates: Requirements 3.2, 6.5, 6.6**

### Property 6: create_design produces a fresh empty design

For any valid name, postcode, and lot boundary, `create_design` returns a Design with those values, a new unique ID, the given northAngle (0 when omitted), and empty structures, beds, and plantPlacements. A subsequent `get_design` with that ID returns an equal Design.

**Validates: Requirements 4.1, 3.1, 2.3**

### Property 7: Invalid input is rejected with the field name and no side effects

For any tool call whose input violates a field constraint (empty `name`; `postcode` not exactly four ASCII digits; `lot_boundary` or `polygon` point count out of range; a non-finite coordinate; `surface` outside the allowed set; `add_bed` name over 100 characters), the tool returns an error naming the violated field (and the point index for coordinate errors), and the data folder is unchanged.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5, 5.2, 5.3, 5.8, 8.1, 8.2**

### Property 8: Beds inside the lot are added and persisted

For any valid Design with a lot boundary and any valid bed polygon that lies entirely within or touching the lot boundary, does not share interior area with any structure or existing bed, and has a name not used by an existing bed, `add_bed` returns a Design containing a Bed with a new ID and the given name, polygon, and surface. Loading the Design from disk yields the same result.

**Validates: Requirements 5.1, 5.7, 2.3, 10.2**

### Property 9: Beds that violate geometry rules are rejected with a bounded warning

For any bed polygon that is not contained in the lot boundary (including any polygon with no interior area intersecting the lot), or that shares interior area with a structure, `addBed` returns `{ ok: false, kind: 'outside_lot' | 'structure_overlap' }` and the `add_bed` tool returns an Error_Result whose text is the warning (naming the rule, and the structure name for overlap). The warning is at most 200 characters, the Bed is not added, and the stored Design is unchanged. When the bed violates several rules, the first in the fixed order (duplicate name, containment, overlap) decides the result.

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

### Property 16: Every tool response is an Error_Result or a Success_Result

For any tool call with any input (valid, invalid, or referencing a missing design), the response is exactly one of: an Error_Result (`isError` true and a non-empty text block), or a Success_Result (`isError` absent or false, a text block whose JSON equals `structuredContent`). Every rejection category (validation, not found, corrupt file, duplicate name, outside lot, structure overlap, bed overlap, item not found, write failure) yields an Error_Result and leaves the stored Design unchanged. Geometry warnings are Error_Results.

**Validates: Requirements 8.2, 8.4, 8.5, 8.6, 8.7, 8.8, 10.9**

### Property 17: Containment warning names the greatest-overshoot edge and distance

For any lot boundary and any bed polygon that extends beyond one or more lot edges, the `add_bed` warning is at most 200 characters, names the zero-based index of the lot edge with the greatest overshoot, and states that overshoot in metres rounded to 2 decimal places. In particular:

- For any convex lot and any bed that extends beyond exactly one edge by a known distance d, the warning contains that edge's index and d rounded to 2 decimal places.
- For any bed that crosses several edges by known distances, the warning names the edge with the largest distance (ties go to the lowest index).
- For any non-convex lot, points that lie on the outward side of an edge's line but inside the lot do not contribute to any edge's overshoot. When no edge has a positive overshoot, the warning names the edge nearest the farthest outside point with that point's distance.

The Bed is not added and the stored Design is unchanged.

**Validates: Requirements 5.4, 5.10, 8.3, 10.6**

### Property 18: Invalid design IDs never reach the filesystem

For any string that does not match `DESIGN_ID_PATTERN` (including `../x`, `..\x`, absolute POSIX and Windows paths, drive-letter paths, strings containing NUL bytes, uppercase UUIDs, non-v4 UUIDs, and the empty string), each of `get_design`, `add_bed`, and `remove_item` returns an Error_Result naming `design_id`, and a `design://{id}` resource read throws `ResourceNotFound`. In every case no filesystem function is called. Direct calls to `DesignStore.load` and `save` with such an ID also make no filesystem call. For any ID generated by `create_design`, the ID matches the pattern, and any client-supplied `id` or `design_id` in the `create_design` input is ignored.

**Validates: Requirements 1.6, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 10.7, 10.8**

### Property 19: list_designs returns exactly the valid saved designs and changes nothing

For any set of valid Designs saved in the data folder (including the empty set), any set of additional corrupt or schema-invalid `*.json` files, and any arguments object passed to the call, `list_designs` returns a Success_Result (`isError` absent) whose `structuredContent.designs` contains exactly one `{ id, name, postcode }` entry per valid saved Design, with values equal to the saved Design's, and no entry for corrupt files. The text block parses to the same object as `structuredContent`. The result is an empty list when no valid Designs are saved. Across the call, no write, rename, or delete function is invoked, and the bytes of every file in the data folder are unchanged. Calling it twice returns equal results.

**Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 10.10**

### Property 20: Beds that overlap an existing bed are rejected

For any Design with existing beds and any new bed polygon inside the lot that shares no interior area with a structure, `addBed` returns `{ ok: false, kind: 'bed_overlap' }` with a warning of at most 200 characters naming the first conflicting bed when the polygon shares interior area with an existing bed, and the Design is unchanged. When the polygon only touches existing beds along an edge or at a corner, the bed is added.

**Validates: Requirements 5.7, 5.12, 8.3, 10.11**
## Error Handling

| Condition | Response |
| --- | --- |
Every row below, except resource errors, is an Error_Result: `errorResult(message)` with `isError: true` and a single text block.

| Condition | Message text |
| --- | --- |
| Input validation failure (including `design_id` not matching `DESIGN_ID_PATTERN`) | Names the field and the violated constraint, e.g. `Invalid design_id: must be a lowercase UUID v4`; no I/O performed |
| Design file missing or unreadable (`get_design`, `add_bed`, `remove_item`) | `NOT_FOUND: No design with the given design_id exists.` (code `NOT_FOUND:`, a space, then the message) |
| Design file corrupt or schema-invalid | `Design file is corrupt or invalid`; file untouched |
| Duplicate bed name (`duplicate_name`) | `A bed named "<name>" already exists in this design` (name truncated if long) |
| Bed outside lot (`outside_lot`) | Warning of at most 200 chars with the greatest-overshoot edge index and distance (2 decimal places); design not modified |
| Bed overlaps structure (`structure_overlap`) | Warning of at most 200 chars naming the structure; design not modified |
| Bed overlaps an existing bed (`bed_overlap`) | Warning of at most 200 chars naming the existing bed; design not modified |
| Item not found (`item_not_found`) | `Item not found` |
| Write failure | `Failed to save design: <reason>`; temp file removed on a best-effort basis |
| Resource not found, or `{id}` not matching the pattern | MCP `McpError` code `-32002` (protocol error, not a tool result) |
| Unexpected exception | caught in the handler wrapper, logged to stderr, returned as Error_Result `Internal error` |

Error messages never include absolute filesystem paths. Warning strings are built through `messages.ts`, which truncates to 200 characters.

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
  - Bed past a single edge by a known distance (Property 17): generate a convex lot rectangle, pick an edge index and a distance `d` (one or two decimals, 0.01 to 20), and build a bed rectangle inside the lot whose side facing that edge is moved `d` metres beyond it. The expected warning contains `lot edge {index}` and `{d.toFixed(2)} m`. Rectangles are generated in both stored orientations (counter-clockwise and clockwise) to check index mapping.
  - Bed past several edges: generate a rectangular lot and a larger bed that extends beyond two or more edges by distinct known distances (distinct by at least 0.02 to avoid rounding ties). The expected edge is the one with the maximum distance. A separate case uses equal distances to check the lowest-index tie rule.
  - Non-convex lot: an L-shaped lot with a bed whose vertices sit in the lot's inner corner region (on the outward side of a reflex edge's line but inside the lot) plus one vertex outside. The expected edge is derived from the outside vertex only.
  - Invalid design IDs (Property 18): `fc.string()` filtered against `DESIGN_ID_PATTERN`, mixed with fixed seeds `../x`, `..\x`, `/etc/passwd`, `\\server\share\x`, `C:\x`, `C:/x`, `a\u0000b`, a valid UUID followed by `\n`, an uppercase valid UUID, a UUID v1 string, and the empty string. Also generate strings by splicing `..`, `/`, `\`, `:`, and `\u0000` into a valid UUID.
  - Operations (pure, no filesystem): `addBed` and `removeItem` properties run directly against generated Design objects, so they need no temp directory.
- Property 9's "no interior area intersecting the lot" case covers Requirement 10.4. Property 17 covers Requirement 10.6.
- Property 18 uses a filesystem spy. Tests build the `DesignStore` over a module-level `fs/promises` wrapper (or `vi.mock('node:fs/promises')`) whose functions are `vi.fn` spies delegating to the real implementation. Each run resets the spies, makes the call, and asserts that the total call count across all `fs` functions is 0 and that the result is an Error_Result (or `ResourceNotFound`). The same test drives the MCP handlers through an in-memory client/server pair.
- Property 16 and Requirement 10.9: tests call each tool through the in-memory client. Property 16 asserts the Error_Result or Success_Result shape for generated inputs.
- Property 19: generate a list of valid Designs (unique IDs), a list of corrupt file contents written under valid-pattern names, and an arbitrary arguments object. Seed a fresh temp folder, snapshot all file bytes, call `list_designs` through the in-memory client with the write-spying `fs` wrapper, then compare the result to the expected summaries (as sets) and assert zero write calls and identical file bytes.

**Unit tests (examples and edge cases)**

- `get_design`, `create_design`, `add_bed`, `remove_item`: at least one success path and every documented error and warning path per tool (Requirement 10.1).
- `list_designs` (Requirement 10.10), run through the in-memory client with a temp data folder:
  - Several saved Designs: the result lists each one's id, name, and postcode, and the text block equals `structuredContent`.
  - No saved Designs: a Success_Result with `designs: []`.
  - One corrupt file (invalid JSON) and one schema-invalid file next to valid Designs: the valid Designs are still listed, the bad files are skipped, a note appears on stderr, and the call does not fail.
  - The tool listing shows `annotations.readOnlyHint === true` and `annotations.idempotentHint === true` for `list_designs`.
  - A filesystem spy over `fs/promises` records no `writeFile`, `rename`, `mkdir`, `rm`, `unlink`, or other write calls during the call.
  - Arguments such as `{ foo: 1 }` are ignored and give the same result as no arguments.
- Boundary counts: lot boundary with 2, 3, 10,000, and 10,001 points; bed polygon with 2, 3, 1000, and 1001 points; bed name of 0, 1, 100, and 101 characters.
- Unknown `design_id` returns not-found, including when `item_id` is also unknown (Requirement 6.3).
- Postcode `"0800"` keeps its leading zero through create, save, and load.
- Structure overlap warning names the structure; touching-only bed is accepted.
- Bed overlap warning names the existing bed; a bed touching an existing bed only along an edge or at a corner is accepted; a bed that overlaps both a structure and an existing bed returns `structure_overlap` (rule order).
- Example for Requirement 10.6: a 20 x 15 lot with corners (0,0), (20,0), (20,15), (0,15) and a bed extending 1.25 m past edge 2 (the top edge, y = 15) returns a warning of at most 200 characters containing `lot edge 2` and `1.25 m`. A bed crossing edge 1 by 0.5 m and edge 2 by 1.25 m names edge 2.
- `maxOvershoot` unit cases: single edge crossed, two edges crossed, tie goes to the lowest index, rounding (0.125 and 1.005-style inputs round via the documented method), clockwise-stored lot, non-convex lot with an inside point beyond a reflex edge's line (ignored), and the fallback case (bed spanning a notch with no outside vertex) returning the nearest edge.
- Result-format unit tests (Requirement 10.9): one test per rejection category (validation, design not found, corrupt file, duplicate bed name, outside lot, structure overlap, bed overlap, item not found, write failure) asserting `isError === true` and exactly one text block with the message; one test per tool success asserting a text block, `structuredContent`, JSON text equal to `structuredContent`, and `isError` absent or false.
- Design ID unit tests (Requirements 10.7, 12): `get_design`, `add_bed`, and `remove_item` with `../x` and a non-v4 UUID, and a `design://../x` read, are rejected with the `fs` spy showing zero calls. `isValidDesignId` accepts `crypto.randomUUID()` output. `DesignStore.load('../x')` returns `not_found` and `save` with an invalid ID returns a write error, both with zero `fs` calls. `create_design` called with an extra `id` field returns a different, generated ID.
- `addBed` rule-order unit tests: a bed that is both a duplicate name and outside the lot returns `duplicate_name`; one that is both outside the lot and overlapping a structure returns `outside_lot`.
- Write failure (mocked `fs.rename` rejecting) returns a human-readable error and leaves the existing file intact.
- Resource read returns MIME type `application/json`; missing design raises code `-32002`.
- File naming: a created design exists at `{data}/{id}.json`.

**Integration and smoke tests**

- Start the built server as a child process with a temp working directory and the MCP SDK client over stdio: verify `./data` is created at startup, the tool list contains the five tools, and the `design://` resource template is advertised (Requirements 2.2, 9.1, 9.2).
- Collect all stdout from the child process during a create/get/add/remove session and assert every line is a JSON-RPC message, with diagnostics only on stderr (Requirement 9.3).
- README check: contains a "Connecting to Kiro" section with a JSON block including `command`, `args`, and transport fields; documents `npm run build` and `npm start`; lists all five tools (`get_design`, `create_design`, `add_bed`, `remove_item`, `list_designs`) with a one-line description each, and the resource; states stdio transport with no port required (Requirement 11).

**Scripts:** `npm test` runs `vitest --run` (single execution, no watch mode).
