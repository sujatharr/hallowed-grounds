# Implementation Plan: Hallowed Grounds MCP Server

## Overview

Implement the TypeScript MCP server (Node 20+, ESM) bottom-up: project setup and core helpers, then schema and store, geometry, pure design operations, the validator, and finally the MCP server wiring (tools, resource, stdio entry point) and README. Tests use `vitest` and `fast-check`. A small set of tests is required (ID safety, store round trip/not_found/corrupt, geometry, and add/remove operations); all other property and unit tests are optional (`*`) and stay separate sub-tasks placed next to the code they check. A final manual end-to-end check with Kiro is also required. Every property test runs at least 100 iterations and carries the tag `Feature: hallowed-grounds-mcp-server, Property N: <text>`.

## Tasks

- [x] 1. Set up project structure and core helpers
  - [x] 1.1 Initialise the project
    - Create `package.json` (ESM, scripts `build`, `start`, `test` = `vitest --run`), `tsconfig.json`, `vitest.config.ts`
    - Add dependencies: `@modelcontextprotocol/sdk`, `zod`, `polygon-clipping`; dev: `typescript`, `vitest`, `fast-check`, `@types/node`
    - _Requirements: 9.1, 11.2_

  - [x] 1.2 Create core types and helper modules
    - `src/types.ts`: Point, Surface, StructureType, Bed, Structure, PlantPlacement, Design, DesignSummary
    - `src/ids.ts`: `DESIGN_ID_PATTERN`, `isValidDesignId`, `newDesignId` (`crypto.randomUUID()`)
    - `src/log.ts`: stderr-only logger
    - `src/response.ts`: `okResult` (text JSON plus `structuredContent`, no `isError`) and `errorResult` (`isError: true`, one text block)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 8.4, 8.6, 8.8, 9.3, 12.1_

  - [x] 1.3 Write tests for design ID validation (`src/ids.test.ts`)
    - Unit tests: `isValidDesignId` rejects `../x`, `..\x`, absolute paths (`/etc/passwd`, `\windows\x`), drive-letter paths (`C:\x`, `C:/x`), strings containing NUL bytes, non-UUID strings, non-v4 UUIDs, and uppercase UUIDs
    - fast-check property (at least 100 runs): for all generated `newDesignId()` values, `isValidDesignId` returns true; for all arbitrary strings that do not match the lowercase v4 pattern, it returns false
    - _Requirements: 1.5, 1.6, 12.1, 12.2_

- [x] 2. Implement schema and persistence
  - [x] 2.1 Implement stored-design zod schema
    - `src/schema.ts`: Design, Structure, Bed, PlantPlacement schemas with the ranges from the design (postcode, northAngle 0-359, spread 0.01-150, at least 3 points, placement `bedId` must reference a bed, ID uniqueness check)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.5_

  - [x] 2.2 Implement `DesignStore`
    - `src/store.ts`: `init` (mkdir -p `./data`), `load` (ok / not_found / corrupt), `save` (temp file plus rename, `write_error` result), `listIds`, `listSummaries` (read-only, skips corrupt files, logs to stderr)
    - Private `pathFor` validates the ID with `isValidDesignId` before any `fs` call
    - Serialize load-modify-save per design with a promise queue
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 12.6, 13.4, 13.5_

  - [x] 2.3 Write store tests with a temp folder (`src/store.test.ts`)
    - Use `fs.mkdtemp` for a fresh data folder per test and remove it afterwards
    - **Property 1: Design serialization round trip** - fast-check: for all generated valid designs, `save` then `load` returns an equivalent design (postcode `"0800"` keeps its leading zero)
    - not_found: `load` of a valid but unsaved ID returns `not_found`
    - **Property 4: Corrupt files are rejected and left unchanged** - for malformed JSON and schema-invalid files written to the folder, `load` returns `corrupt` and the file bytes are unchanged
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 2.3, 2.4, 2.5, 2.6, 3.1, 10.5**

  - [x] 2.4 Write property test for schema validation ranges
    - **Property 2: Schema accepts exactly the valid entity ranges**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4**

  - [x] 2.5 Write additional store unit tests (`src/store.extra.test.ts`)
    - File naming `{data}/{id}.json`, `init` creates the folder, write failure (mocked `rename` rejecting) leaves the existing file intact, `load('../x')` and `save` with an invalid ID make no `fs` calls
    - _Requirements: 2.1, 2.2, 2.7, 12.6_

- [x] 3. Implement the Geometry Engine
  - [x] 3.1 Implement `src/geometry.ts`
    - `containedIn` and `sharesInterior` using `polygon-clipping` with `EPS = 1e-9`; accept open or closed rings; reject zero-area and self-intersecting polygons as not contained
    - `maxOvershoot` with outward-normal signed distances over outside vertices only, lowest-index tie rule, rounding to 2 decimals at output, and the nearest-edge fallback
    - _Requirements: 5.4, 5.7, 5.10_

  - [x] 3.2 Write geometry property tests (`src/geometry.property.test.ts`)
    - fast-check generators for a rectangular lot, a structure inside it, and beds
    - Beds strictly inside the lot are `containedIn` the lot
    - Beds sharing area with a structure give `sharesInterior` true
    - Beds sharing only an edge or a single point with a structure give `sharesInterior` false and remain contained in the lot
    - **Validates: Requirements 5.1, 5.4, 5.5, 5.7, 10.2, 10.4**

  - [x] 3.3 Write property test for closed-ring invariance
    - **Property 11: Closed-ring representation does not change geometry verdicts**
    - **Validates: Requirements 5.7**

  - [x] 3.4 Write unit tests for `maxOvershoot` and geometry
    - Single edge, two edges, tie to lowest index, rounding, clockwise-stored lot, non-convex lot with an inside point beyond a reflex edge line, fallback case, touching-only bed accepted
    - _Requirements: 5.4, 5.7, 5.10, 10.6_

- [x] 4. Implement messages and pure design operations
  - [x] 4.1 Implement `src/messages.ts`
    - `outsideLotWarning(edgeIndex, distance)` and `structureOverlapWarning(name)`, duplicate-name message, all capped at 200 characters; truncation never cuts the edge index or distance
    - _Requirements: 5.4, 5.5, 8.3_

  - [x] 4.2 Implement `src/operations.ts`
    - `createDesign` (northAngle 0, empty lists), `addBed` (order: duplicate name, containment, structure overlap; immutable result), `removeItem` (bed with cascade, or placement, else `item_not_found`)
    - _Requirements: 4.1, 5.1, 5.4, 5.5, 5.9, 6.1, 6.2, 6.4_

  - [x] 4.3 Write property test for added beds (`src/operations.add.property.test.ts`)
    - **Property 8: Beds inside the lot are added and persisted**
    - fast-check: for all designs and beds strictly inside the lot, `addBed` then save to a temp-folder store and load (the `get_design` path) returns a design whose beds contain the added bed
    - **Validates: Requirements 5.1, 5.7, 2.3, 10.2**

  - [x] 4.4 Write property test for removed items (`src/operations.remove.property.test.ts`)
    - **Property 13: Removing a placement removes only that placement**
    - fast-check: for all designs with beds and placements, after `removeItem` of a bed or placement ID the item never appears in the resulting design (nor after save and load), and all other items remain
    - **Validates: Requirements 6.1, 6.2, 10.3**

  - [x] 4.5 Write property test for bed removal cascade (`src/operations.cascade.property.test.ts`)
    - **Property 12: Removing a bed cascades to its placements**
    - fast-check: for all designs, removing a bed removes every placement whose `bedId` references it and keeps the others
    - **Validates: Requirements 6.1, 10.3**

  - [x] 4.6 Write property test for unique IDs
    - **Property 3: Generated IDs are unique**
    - **Validates: Requirements 1.5**

  - [x] 4.7 Write property test for geometry rejections
    - **Property 9: Beds that violate geometry rules are rejected with a bounded warning**
    - **Validates: Requirements 5.4, 5.5, 8.3, 10.4**

  - [x] 4.8 Write property test for duplicate bed names
    - **Property 10: Duplicate bed names are rejected**
    - **Validates: Requirements 5.9**

  - [x] 4.9 Write property test for unknown item IDs
    - **Property 14: Unknown item IDs leave the design unchanged**
    - **Validates: Requirements 6.4**

  - [x] 4.10 Write property test for the containment warning
    - **Property 17: Containment warning names the greatest-overshoot edge and distance**
    - **Validates: Requirements 5.4, 5.10, 8.3, 10.6**

  - [x] 4.11 Write unit tests for operations
    - Rule order (duplicate and outside returns `duplicate_name`; outside and overlap returns `outside_lot`), structure overlap names the structure, 20x15 lot example with 1.25 m overshoot on edge 2 and the two-edge example naming edge 2
    - _Requirements: 5.4, 5.5, 5.9, 10.6_

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement the Validator
  - [x] 6.1 Implement `src/validator.ts`
    - `validateGetDesign`, `validateCreateDesign`, `validateAddBed`, `validateRemoveItem` returning `{ ok, value } | { ok: false, error: { field, message } }`
    - Rules per the design table: design ID pattern, blank `item_id`, name lengths, postcode `/^[0-9]{4}$/`, lot boundary 3-10,000 points, bed polygon 3-1000 points, finite coordinates with point index in the message, surface list; ignore `id` / `design_id` in `create_design`
    - _Requirements: 3.2, 4.2, 4.3, 4.4, 4.5, 5.2, 5.3, 5.8, 6.5, 6.6, 8.1, 8.2, 12.1, 12.2, 12.3_

  - [x] 6.2 Write property test for blank or non-string IDs
    - **Property 5: Blank or non-string IDs are rejected**
    - **Validates: Requirements 3.2, 6.5, 6.6**

  - [x] 6.3 Write property test for invalid input rejection
    - **Property 7: Invalid input is rejected with the field name and no side effects**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 5.2, 5.3, 5.8, 8.1, 8.2**

  - [x] 6.4 Write unit tests for validator boundaries
    - Lot boundary with 2, 3, 10,000, 10,001 points; bed polygon with 2, 3, 1000, 1001 points; bed name of 0, 1, 100, 101 characters
    - _Requirements: 4.4, 5.3, 5.8_

- [x] 7. Wire the MCP server
  - [x] 7.1 Implement tool handlers in `src/server.ts`
    - Register `get_design`, `create_design`, `add_bed`, `remove_item`, `list_designs` with permissive zod inputs and Design `outputSchema`; `list_designs` has an empty input schema (arguments ignored) and annotations `readOnlyHint: true`, `idempotentHint: true`
    - Handler flow: validate, load, pure operation, save, `okResult` / `errorResult`; catch unexpected exceptions as `Internal error`; call `sendResourceListChanged` after create and remove
    - _Requirements: 2.3, 2.4, 3.1, 3.3, 4.1, 5.1, 5.6, 6.1, 6.2, 6.3, 8.2, 8.4, 8.5, 8.6, 8.7, 8.8, 12.1, 12.3, 13.1, 13.2, 13.3, 13.5, 13.6_

  - [x] 7.2 Register the `design://{id}` resource in `src/server.ts`
    - `ResourceTemplate` with `list` from `store.listIds()`; read handler checks `isValidDesignId` first, throws `McpError(-32002)` for invalid or missing IDs; returns `application/json` text
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 12.4, 12.5_

  - [x] 7.3 Implement `src/index.ts`
    - Initialise the store, build the server, connect `StdioServerTransport`; no stdout output other than protocol messages
    - _Requirements: 2.2, 9.1, 9.2, 9.3_

  - [x] 7.4 Write property test for `create_design`
    - **Property 6: create_design produces a fresh empty design**
    - **Validates: Requirements 4.1, 3.1, 2.3**

  - [x] 7.5 Write property test for the resource list
    - **Property 15: Resource list matches stored designs**
    - **Validates: Requirements 7.1, 7.2, 7.4, 7.5**

  - [x] 7.6 Write property test for result shapes
    - **Property 16: Every tool response is an Error_Result or a Success_Result**
    - **Validates: Requirements 8.2, 8.4, 8.5, 8.6, 8.7, 8.8, 10.9**

  - [x] 7.7 Write property test for invalid design IDs
    - **Property 18: Invalid design IDs never reach the filesystem**
    - Use a filesystem spy and the in-memory client/server pair
    - **Validates: Requirements 1.6, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 10.7, 10.8**

  - [x] 7.8 Write property test for `list_designs`
    - **Property 19: list_designs returns exactly the valid saved designs and changes nothing**
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 10.10**

  - [x] 7.9 Write unit tests for tools through the in-memory client
    - Success and every error and warning path for `get_design`, `create_design`, `add_bed`, `remove_item`; one test per rejection category in Requirement 8.5 (including write failure); success results carry text and `structuredContent`; unknown design with unknown item returns not-found; resource MIME type and `-32002` for a missing design
    - _Requirements: 3.3, 5.6, 6.3, 7.2, 7.3, 8.5, 8.6, 10.1, 10.9_

  - [x] 7.10 Write unit tests for `list_designs` and design ID safety
    - `list_designs`: several designs, empty list, corrupt and schema-invalid files skipped, annotations present, no write calls, arguments ignored
    - Design IDs: `../x` and non-v4 UUID rejected for the three tools and `design://../x` with zero `fs` calls; `create_design` ignores a supplied `id`
    - _Requirements: 10.7, 10.10, 12.1, 12.3, 12.5, 13.1, 13.3, 13.4, 13.5, 13.6_

  - [x] 7.11 Write integration tests over real stdio
    - Spawn the built server in a temp working directory with the SDK client: `./data` created, five tools and the resource template advertised, stdout contains only JSON-RPC lines during a create/get/add/remove session
    - _Requirements: 2.2, 9.1, 9.2, 9.3_

- [x] 8. Write the README
  - [x] 8.1 Update `README.md`
    - "Connecting to Kiro" section with the JSON config block (`command`, `args`, transport), `npm run build` and `npm start`, the five tools and the `design://` resource with one-line descriptions, and a statement that stdio is used, the client launches the process, and no port is needed
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

  - [ ]* 8.2 Write a README content test
    - Assert the section title, config keys, commands, all five tool names, the resource, and the stdio statement
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

- [x] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Manual end-to-end verification with Kiro
  - [~] 10.1 Verify the server in Kiro through chat (manual, no automated test)
    - Run `npm run build`, then add the MCP config block from the README to Kiro's MCP settings
    - In chat, create a design with an Australian four-digit postcode and lot dimensions in metres
    - Add a bed inside the lot and confirm it appears when the design is fetched
    - Add a bed outside the lot and confirm a rejected result with a clear warning that mentions the lot edge and the overshoot in metres
    - _Requirements: 3.1, 4.1, 5.1, 5.4, 8.3, 9.1, 11.2_

- [x] 11. Reject beds that overlap existing beds
  - [x] 11.1 Add the bed-overlap rule to `addBed`
    - `src/messages.ts`: `bedOverlapWarning(name)` (`Bed overlaps bed "<name>"; bed not added.`, capped at 200 characters)
    - `src/operations.ts`: after the structure-overlap check, reject with `bed_overlap` when `sharesInterior(polygon, bed.polygon)` is true for any existing bed, naming the first conflicting bed; beds that only touch along an edge or at a point are accepted
    - _Requirements: 5.1, 5.7, 5.12, 8.3, 8.5_

  - [x] 11.2 Write property test for bed overlap (`src/operations.bedoverlap.property.test.ts`)
    - **Property 20: Beds that overlap an existing bed are rejected**
    - fast-check: beds sharing area with an existing bed return `bed_overlap` with a warning of at most 200 characters and leave the design unchanged; beds touching only along an edge or at a corner are added
    - **Validates: Requirements 5.7, 5.12, 8.3, 10.11**

  - [x] 11.3 Write unit tests for bed overlap
    - `src/operations.test.ts`: partial overlap and identical polygon rejected naming the bed, edge-only and corner-only touching accepted, structure overlap reported before bed overlap, long bed name keeps the warning within 200 characters
    - `src/server.tools.test.ts`: `add_bed` returns an Error_Result naming the existing bed and leaves the stored design unchanged
    - _Requirements: 5.12, 8.5, 10.1, 10.9, 10.11_

- [x] 12. Remove lawn as a bed surface
  - [x] 12.1 Restrict bed surfaces to mulch and gravel
    - `Surface` type, stored-design schema and Validator accept only `mulch` and `gravel`; `lawn` is rejected naming the `surface` field
    - `add_bed` tool and `surface` descriptions state that areas of the lot without a bed are lawn
    - Test fixtures use `mulch`; `src/surface.test.ts` covers accepted surfaces, `lawn` rejected by the Validator, and a stored bed with `lawn` failing the schema
    - _Requirements: 1.2, 5.1, 5.2_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Tests without `*` (1.3, 2.3, 3.2, 4.3, 4.4, 4.5) and the manual verification task 10.1 are required.
- Each task references specific requirements for traceability.
- Required tests cover Properties 1, 4, 8, 12 and 13 plus ID and geometry checks; the remaining properties are optional sub-tasks, and unit tests cover examples and edge cases.
- Operation-level properties (3, 8, 9, 10, 12, 13, 14, 17) run on pure functions with no filesystem except where a temp-folder store is used; tool-level properties use the in-memory client and temp folders.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1", "3.1", "4.1", "6.1"] },
    { "id": 3, "tasks": ["2.2", "2.4", "3.2", "4.2", "6.2", "6.3", "6.4"] },
    { "id": 4, "tasks": ["2.3", "3.3", "3.4", "4.3", "4.4", "4.5", "4.6", "4.7", "4.8", "4.9", "4.10", "4.11", "7.1"] },
    { "id": 5, "tasks": ["2.5", "7.2"] },
    { "id": 6, "tasks": ["7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9", "7.10", "8.1"] },
    { "id": 7, "tasks": ["7.11", "8.2"] },
    { "id": 8, "tasks": ["10.1", "11.1"] },
    { "id": 9, "tasks": ["11.2", "11.3", "12.1"] }
  ]
}
```
