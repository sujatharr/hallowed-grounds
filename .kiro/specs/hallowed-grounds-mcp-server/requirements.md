# Requirements Document

## Introduction

Hallowed Grounds MCP Server is a TypeScript MCP (Model Context Protocol) server that exposes yard design management capabilities over stdio transport. It allows AI assistants and tools to create, read, and modify landscape designs — including lot boundaries, beds, and plant placements — through a structured set of MCP tools and resources. Designs are persisted as JSON files in a local data directory. This first version covers the core data model and geometry-validated editing tools; plants database, sun analysis, web app, HTTP transport, and the AI agent are out of scope.

## Glossary

- **Server**: The Hallowed Grounds MCP server process, communicating over stdio.
- **Design**: The top-level yard design entity containing a lot, structures, beds, and plant placements.
- **Lot_Boundary**: A polygon defined as an ordered list of (x, y) points in metres representing the outer boundary of the yard.
- **Structure**: A named polygon (house, shed, or fence) placed inside or on the lot representing built elements that beds cannot overlap.
- **Bed**: A named planting area defined as a polygon in metres with a surface type (mulch or gravel). Any area of the lot not covered by a Bed or a Structure is lawn; lawn is not a Bed surface.
- **Plant_Placement**: A record linking a plant species ID to a position (x, y in metres) inside a bed, with a mature spread radius in metres.
- **Item**: A collective term for a Bed or Plant_Placement, both of which can be removed by item ID.
- **Data_Folder**: The local filesystem directory where Design JSON files are stored, one file per design.
- **Geometry_Engine**: The internal module that performs polygon containment and overlap checks.
- **Validator**: The internal module that validates all incoming tool inputs before processing.
- **Postcode**: An Australian four-digit postcode associated with a design for climate and region context, stored as a 4-character string so that leading zeros are kept (e.g. "0800"). Valid only if it is exactly four digits.
- **Design_ID_Pattern**: The regular expression `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/`, which matches exactly the lowercase UUID v4 strings the Server generates as Design IDs.
- **Error_Result**: An MCP tool result with `isError` set to true and a text content block containing a human-readable message.
- **Success_Result**: An MCP tool result with a text content block and a `structuredContent` field containing the result object.
- **North_Angle**: The direction of true north on the page, in decimal degrees (0 to 359) measured clockwise from the top of the plan to true north. 0 means the top of the plan is true north; 90 means north is to the right of the page. Left, right, up and down always refer to the page, never the compass. Designs are located in the southern hemisphere, so north is the sunny side (relevant to later sun-analysis specs, not this one).

## Requirements

### Requirement 1: Design Data Model

**User Story:** As a landscape designer using an AI assistant, I want the server to maintain a rich design data model, so that all yard design information is consistently structured and retrievable.

#### Acceptance Criteria

1. THE Server SHALL represent each Design with a unique string ID, a name, a Postcode, a North_Angle in decimal degrees (0–359 inclusive), a Lot_Boundary polygon (list of at least three (x, y) points in metres), zero or more Structures, zero or more Beds, and zero or more Plant_Placements.
2. THE Server SHALL represent each Bed with a unique string ID, a name, a polygon (list of at least three (x, y) points in metres), and a surface type of exactly one of: `mulch` or `gravel`.
3. THE Server SHALL represent each Plant_Placement with a unique string ID, a plant species ID string, a bed ID string that references an existing Bed within the same Design, a position (x, y) in metres, and a mature spread in metres in the range 0.01 to 150 inclusive.
4. THE Server SHALL represent each Structure with a unique string ID, a name, a type of exactly one of: `house`, `shed`, or `fence`, and a polygon (list of at least three (x, y) points in metres).
5. THE Server SHALL generate all IDs using a collision-resistant algorithm (such as UUID v4) to ensure uniqueness across designs.
6. THE Server SHALL generate every Design ID itself as a lowercase UUID v4 string that matches the Design_ID_Pattern.

### Requirement 2: JSON File Persistence

**User Story:** As a developer running the server locally, I want designs saved as JSON files in a data folder, so that designs survive server restarts without a database.

#### Acceptance Criteria

1. THE Server SHALL store each Design as a separate JSON file named `{design_id}.json` in the Data_Folder.
2. WHEN the Server starts, THE Server SHALL create the Data_Folder at the default path `./data` relative to the Server's working directory if it does not already exist.
3. WHEN a Design is created or modified, THE Server SHALL write the updated Design JSON to the corresponding file before returning a response.
4. IF a write to the Data_Folder fails, THEN THE Server SHALL return an error response containing a human-readable description of the failure.
5. WHEN the Server reads a Design from disk, THE Server SHALL parse the JSON and validate it against the Design schema before returning the Design.
6. IF the JSON file for a requested Design fails to parse or fails Design schema validation, THEN THE Server SHALL return an error response indicating the file is corrupt or invalid without modifying the file.
7. IF the JSON file for a requested Design does not exist or cannot be read, THEN THE Server SHALL return an error response indicating the Design was not found, using the message `NOT_FOUND: No design with the given design_id exists.` for tool calls.

### Requirement 3: `get_design` Tool

**User Story:** As an AI assistant, I want to retrieve a full design by ID, so that I can inspect the current state of a yard before suggesting changes.

#### Acceptance Criteria

1. WHEN `get_design` is called with a valid `design_id`, THE Server SHALL return a JSON object containing the Design's id, name, postcode, northAngle, lotBoundary, structures, beds, and plantPlacements fields.
2. IF `design_id` is missing, not a string, or a string containing only whitespace, THEN THE Validator SHALL return a validation error indicating the missing or invalid field.
3. IF no Design file exists for the given `design_id`, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.` (the code `NOT_FOUND:`, a space, then the message).

### Requirement 4: `create_design` Tool

**User Story:** As a landscape designer, I want to create a new yard design with a name, postcode, and lot boundary, so that I have a blank canvas to start placing structures and beds.

#### Acceptance Criteria

1. WHEN `create_design` is called with a valid `name`, `postcode`, and `lot_boundary`, and an optional `northAngle`, THE Server SHALL create a new Design with a unique generated ID, an empty Structures list, an empty Beds list, an empty Plant_Placements list, and a North_Angle equal to the supplied `northAngle` (or 0 when `northAngle` is omitted), then return the complete Design object containing all of those fields.
2. IF `name` is missing or is not a non-empty string, THEN THE Validator SHALL reject the call and return an error response that identifies the `name` field as invalid.
3. IF `postcode` is not a string of exactly four ASCII digits (leading zeros preserved, e.g. "0800"), THEN THE Validator SHALL reject the call and return an error response that identifies the `postcode` field as invalid.
4. IF `lot_boundary` contains fewer than 3 or more than 10,000 coordinate points, THEN THE Validator SHALL reject the call and return an error response stating that the polygon boundary must contain between 3 and 10,000 points.
5. IF any point in `lot_boundary` is not a pair of finite numbers, THEN THE Validator SHALL reject the call and return an error response that identifies the invalid point by its index in the list.
6. IF `northAngle` is supplied and is not a finite number from 0 to 359 inclusive, THEN THE Validator SHALL reject the call and return an error response that identifies the `northAngle` field as invalid, and the Server SHALL not create a Design.

### Requirement 5: `add_bed` Tool

**User Story:** As a landscape designer, I want to add a named planting bed to a design, so that I can define planting areas within the yard.

#### Acceptance Criteria

1. WHEN `add_bed` is called with a `design_id` corresponding to an existing Design, a non-empty `name` of 1–100 characters that is unique within the Design, a `polygon` of 3–1000 (x, y) points, a `surface` of `mulch` or `gravel`, and the polygon is entirely within or touching the boundary of the Lot_Boundary and does not share interior area with any Structure or any existing Bed in the Design, THE Server SHALL add the Bed to the Design, persist the updated Design, and return the updated Design object.
2. IF `surface` is not one of `mulch` or `gravel` (including the value `lawn`), THEN THE Validator SHALL return a validation error naming the `surface` field and listing the accepted values.
3. IF the bed `polygon` contains fewer than three or more than 1000 (x, y) points, THEN THE Validator SHALL return a validation error stating the required polygon point count range of 3 to 1000.
4. IF the bed polygon is not entirely within or touching the boundary of the Lot_Boundary, THEN THE Server SHALL return a warning message of at most 200 characters stating that the bed extends outside the lot boundary, naming the Lot_Boundary edge with the greatest overshoot by its zero-based edge index (for example "lot edge 2") and stating the overshoot distance in metres rounded to 2 decimal places, without adding the Bed to the Design.
5. IF the bed polygon shares interior area with any Structure polygon, THEN THE Server SHALL return a warning message identifying the name of the conflicting Structure, without adding the Bed to the Design.
6. IF `design_id` does not correspond to an existing Design, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`
7. THE Geometry_Engine SHALL determine containment and overlap using closed-polygon semantics (first point equals last point semantically), where containment requires all points and edges of the bed polygon to lie within or on the boundary of the Lot_Boundary, and overlap is defined as a non-zero shared interior area between the bed polygon and a Structure polygon or an existing Bed polygon. Polygons that only touch along an edge or at a point do not overlap.
8. IF the `name` is empty or exceeds 100 characters, THEN THE Validator SHALL return a validation error naming the `name` field and stating the required length of 1 to 100 characters.
9. IF the bed `name` is identical to the name of an existing Bed within the same Design, THEN THE Server SHALL return an error indicating that a bed with that name already exists in the Design, without adding the Bed.
10. WHEN a bed polygon is not entirely within or touching the Lot_Boundary, THE Geometry_Engine SHALL compute, for each Lot_Boundary edge that the bed polygon crosses, the overshoot as the maximum distance in metres from that edge to any bed polygon point lying beyond it, and SHALL report the edge index and overshoot of the edge with the greatest overshoot, with the overshoot rounded to 2 decimal places.
11. THE `add_bed` tool description and input descriptions SHALL state that left, right, up and down refer to the page and not the compass, and that when a user names a compass direction the client uses the design's `northAngle` to work out which side of the page that is.
12. IF the bed polygon shares interior area with the polygon of any existing Bed in the same Design, THEN THE Server SHALL return a warning message of at most 200 characters identifying the name of the conflicting Bed, without adding the Bed to the Design. A bed that only touches an existing Bed along an edge or at a point SHALL be accepted.

### Requirement 6: `remove_item` Tool

**User Story:** As a landscape designer, I want to remove a bed or plant placement from a design by ID, so that I can correct mistakes without recreating the whole design.

#### Acceptance Criteria

1. WHEN `remove_item` is called with a valid `design_id` and `item_id` that matches a Bed in the Design, THE Server SHALL atomically remove that Bed and all Plant_Placements whose `bed_id` matches the removed Bed's ID, persist the updated Design, and return the updated Design object.
2. WHEN `remove_item` is called with a valid `design_id` and `item_id` that matches a Plant_Placement in the Design, THE Server SHALL remove that Plant_Placement, persist the updated Design, and return the updated Design object.
3. IF `design_id` does not correspond to an existing Design, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`, regardless of the value of `item_id`.
4. IF the Design exists but `item_id` does not match any Bed or Plant_Placement in the Design, THEN THE Server SHALL return an error indicating the item was not found.
5. IF `item_id` is missing, not a string, or a string containing only whitespace, THEN THE Validator SHALL return a validation error naming the `item_id` field.
6. IF `design_id` is missing, not a string, or a string containing only whitespace, THEN THE Validator SHALL return a validation error naming the `design_id` field.

### Requirement 7: `design://` Resource

**User Story:** As an AI assistant, I want to read a design as a named MCP resource, so that I can reference design state without invoking a tool call.

#### Acceptance Criteria

1. THE Server SHALL expose each existing Design as an MCP resource at the URI `design://{id}`, where `{id}` is the Design's unique string ID.
2. WHEN the `design://{id}` resource is read and the Design exists, THE Server SHALL return the Design serialized as a UTF-8 JSON string with MIME type `application/json`.
3. IF the Design identified by `{id}` does not exist, THEN THE Server SHALL return an MCP `ResourceNotFound` error.
4. WHEN an MCP client requests the resource list, THE Server SHALL return a list of all `design://{id}` URIs for all currently stored Designs.
5. WHEN a Design is created or removed, THE Server SHALL update the resource list so that subsequent resource-list requests reflect the current set of Designs.

### Requirement 8: Input Validation and Warnings

**User Story:** As an AI assistant, I want all tool responses to carry structured warnings rather than silent failures, so that I can surface actionable feedback to the user.

#### Acceptance Criteria

1. THE Validator SHALL check every required field of every tool input before any business logic executes.
2. WHEN a tool input fails validation, THE Server SHALL return an Error_Result whose message identifies the specific field name and the constraint that was violated, without executing any business logic.
3. WHEN a geometry rule is violated (bed polygon extends outside the lot boundary, bed polygon shares interior area with a Structure, or bed polygon shares interior area with an existing Bed), THE Server SHALL return a warning string in the tool response that names the violated rule and is at most 200 characters, and WHEN the violated rule is the bed polygon extending outside the lot boundary, THE Server SHALL include in that warning the Lot_Boundary edge index with the greatest overshoot and the overshoot distance in metres rounded to 2 decimal places, truncating any other descriptive text so that the warning remains within 200 characters.
4. THE Server SHALL never return an empty response body or a response body that is neither an Error_Result nor a Success_Result for any tool call covered by these requirements.
5. WHEN a tool call is rejected for any of the following reasons, THE Server SHALL return an Error_Result: validation error, design not found, corrupt or invalid Design file, duplicate bed name, bed-outside-lot-boundary warning, bed-structure-overlap warning, bed-bed-overlap warning, item not found, or write failure.
6. WHEN a tool call succeeds, THE Server SHALL return a Success_Result whose `structuredContent` contains the result object (for example the Design) and whose text content block contains the same result serialized as JSON.
7. WHEN a geometry rule is violated and the Server returns a warning, THE Server SHALL return the warning text as the message of an Error_Result and SHALL leave the Design unchanged.
8. THE Server SHALL NOT set `isError` to true on a Success_Result.

### Requirement 9: stdio Transport

**User Story:** As a developer, I want the server to communicate over stdio, so that I can connect it to Kiro and other MCP-compatible clients without network configuration.

#### Acceptance Criteria

1. THE Server SHALL use the stdio transport provided by the official MCP TypeScript SDK to handle all MCP communication.
2. WHEN the Server process is started, THE Server SHALL begin listening on stdin and writing responses to stdout before exchanging any MCP messages, without requiring any additional configuration flags.
3. THE Server SHALL not print any log, debug, startup, or diagnostic messages to stdout; all such output SHALL be written to stderr only.

### Requirement 10: Unit and Property-Based Tests

**User Story:** As a developer, I want unit tests and property-based tests covering geometry rules, so that I can confidently refactor the geometry engine without breaking invariants.

#### Acceptance Criteria

1. THE Test_Suite SHALL include unit tests for `get_design`, `create_design`, `add_bed`, and `remove_item` covering at least one success path and all documented error and warning paths per tool.
2. THE Test_Suite SHALL include a property-based test using fast-check that verifies: for any valid bed polygon generated to lie entirely within a valid lot boundary, calling `add_bed` succeeds and the returned Design contains the new Bed ID.
3. THE Test_Suite SHALL include a property-based test using fast-check that verifies: after `remove_item` is called with a valid item ID, a subsequent `get_design` call returns a Design that does not contain that item ID anywhere in its beds or plantPlacements arrays.
4. THE Test_Suite SHALL include a property-based test using fast-check that verifies: `add_bed` returns a warning or error (does not add the Bed) for any bed polygon that has no interior area intersecting the lot boundary.
5. THE Test_Suite SHALL include a property-based test using fast-check that verifies: for any valid Design object, serializing it to JSON and deserializing it produces an object with identical id, name, postcode, northAngle, lotBoundary, structures, beds, and plantPlacements values (round-trip property).
6. THE Test_Suite SHALL include a unit test and a property-based test using fast-check that verify: for any bed polygon extending beyond a single Lot_Boundary edge by a known distance, the `add_bed` warning is at most 200 characters, names that edge index, and states the known overshoot in metres rounded to 2 decimal places; and when several edges are crossed, the warning names the edge with the greatest overshoot.
7. THE Test_Suite SHALL include a unit test verifying that `get_design`, `add_bed`, and `remove_item` called with a `design_id` that does not match the Design_ID_Pattern, and a read of a `design://` URI whose ID does not match the Design_ID_Pattern, are each rejected without any filesystem access (verified with a filesystem spy or mock).
8. THE Test_Suite SHALL include a property-based test using fast-check that verifies: for any string not matching the Design_ID_Pattern, including `../x`, `..\x`, absolute POSIX and Windows paths, drive-letter paths, and strings containing NUL bytes, each tool call and resource read that accepts a design ID is rejected with no filesystem access.
9. THE Test_Suite SHALL include unit tests verifying that every rejection category listed in Requirement 8 criterion 5 yields an Error_Result and that every successful tool call yields a Success_Result containing both a text content block and `structuredContent`.
10. THE Test_Suite SHALL include unit tests for `list_designs` covering: a success result listing the id, name, and postcode of several saved Designs; an empty list result when no Designs are saved; a corrupt or invalid Design file being skipped while valid Designs are still listed; the `readOnlyHint: true` and `idempotentHint: true` annotations being present on the tool; and no writes to the Data_Folder (verified with a filesystem spy or mock).
11. THE Test_Suite SHALL include a unit test and a property-based test using fast-check that verify: for any existing Bed in a Design, `add_bed` rejects a new bed polygon that shares interior area with it, with a warning of at most 200 characters naming that Bed, and leaves the Design unchanged; and accepts a new bed polygon that only touches it along an edge or at a point.

### Requirement 11: Kiro Connection README

**User Story:** As a developer, I want a README section explaining how to connect the server to Kiro, so that I can integrate it in minutes without guessing at configuration.

#### Acceptance Criteria

1. THE README SHALL include a section titled "Connecting to Kiro" that provides the exact JSON configuration block, including the `command`, `args`, and transport fields, to add to the Kiro MCP settings file.
2. THE README SHALL document the `build` command (e.g., `npm run build`) and the `start` command (e.g., `node dist/index.js`) needed to compile and run the server.
3. THE README SHALL list all available tools (`get_design`, `create_design`, `add_bed`, `remove_item`, `list_designs`) and the `design://` resource with a one-line description of each.
4. THE README SHALL state that the server uses stdio transport, and explain that the MCP client is responsible for launching the server as a child process and communicating via its stdin/stdout — no port or network address is required.

### Requirement 12: Design ID Safety

**User Story:** As a developer running the server locally, I want client-supplied design IDs checked before any filesystem access, so that path traversal sequences can never reach a file path.

#### Acceptance Criteria

1. WHEN `create_design` is called, THE Server SHALL generate the Design ID and ignore any client-supplied `id` or `design_id` value.
2. WHEN `get_design`, `add_bed`, or `remove_item` is called, THE Validator SHALL check `design_id` against the Design_ID_Pattern before any filesystem access occurs.
3. IF the `design_id` of a `get_design`, `add_bed`, or `remove_item` call does not match the Design_ID_Pattern, THEN THE Server SHALL return an Error_Result whose message names the `design_id` field as invalid, without accessing the filesystem.
4. WHEN a `design://{id}` resource is read, THE Server SHALL check `{id}` against the Design_ID_Pattern before any filesystem access occurs.
5. IF `{id}` of a `design://{id}` resource read does not match the Design_ID_Pattern, THEN THE Server SHALL return an MCP `ResourceNotFound` error without accessing the filesystem.
6. THE Server SHALL construct Design file paths only from IDs that match the Design_ID_Pattern, so that path separators, dots, drive letters, and NUL bytes cannot appear in a file path.

### Requirement 13: `list_designs` Tool

**User Story:** As an AI assistant, I want to list all saved designs with their names and postcodes, so that I can discover design IDs and choose which design to work on without already knowing an ID.

#### Acceptance Criteria

1. THE Server SHALL expose the `list_designs` tool with an input schema that accepts no arguments.
2. WHEN `list_designs` is called, THE Server SHALL return a Success_Result whose `structuredContent` contains a list of every saved Design's id, name, and postcode, and whose text content block contains the same result serialized as JSON.
3. IF no Designs are saved, THEN THE Server SHALL return a Success_Result containing an empty list, not an Error_Result.
4. WHEN `list_designs` is called, THE Server SHALL build the list by reading the Design files in the Data_Folder, and IF a stored file is corrupt or fails Design schema validation, THEN THE Server SHALL skip that file and complete the call without failure.
5. THE Server SHALL annotate the `list_designs` tool with `readOnlyHint: true` and `idempotentHint: true`, and THE Server SHALL leave the Data_Folder unmodified during a `list_designs` call.
6. WHEN `list_designs` is called with any arguments, THE Server SHALL ignore the supplied arguments.
