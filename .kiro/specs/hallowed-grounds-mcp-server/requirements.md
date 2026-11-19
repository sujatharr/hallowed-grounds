# Requirements Document

## Introduction

Hallowed Grounds MCP Server is a TypeScript MCP (Model Context Protocol) server that exposes yard design management capabilities over stdio transport. It allows AI assistants and tools to create, read, and modify landscape designs — including lot boundaries, beds, and plant placements — through a structured set of MCP tools and resources. Designs are persisted as JSON files in a local data directory. This first version covers the core data model and geometry-validated editing tools; plants database, sun analysis, web app, HTTP transport, and the AI agent are out of scope.

## Glossary

- **Server**: The Hallowed Grounds MCP server process, communicating over stdio.
- **Design**: The top-level yard design entity containing a lot, structures, beds, and plant placements.
- **Lot_Boundary**: A polygon defined as an ordered list of (x, y) points in metres representing the outer boundary of the yard.
- **Structure**: A named polygon (house, shed, or fence) placed inside or on the lot representing built elements that beds cannot overlap.
- **Bed**: A named planting area defined as a polygon in metres with a surface type (lawn, mulch, or gravel).
- **Plant_Placement**: A record linking a plant species ID to a position (x, y in metres) inside a bed, with a mature spread radius in metres.
- **Item**: A collective term for a Bed or Plant_Placement, both of which can be removed by item ID.
- **Data_Folder**: The local filesystem directory where Design JSON files are stored, one file per design.
- **Geometry_Engine**: The internal module that performs polygon containment and overlap checks.
- **Validator**: The internal module that validates all incoming tool inputs before processing.
- **Postcode**: An Australian four-digit postcode associated with a design for climate and region context, stored as a 4-character string so that leading zeros are kept (e.g. "0800"). Valid only if it is exactly four digits.
- **North_Angle**: The compass bearing in decimal degrees (0–359) indicating which direction is north relative to the lot coordinate system. Designs are located in the southern hemisphere, so north is the sunny side (relevant to later sun-analysis specs, not this one).

## Requirements

### Requirement 1: Design Data Model

**User Story:** As a landscape designer using an AI assistant, I want the server to maintain a rich design data model, so that all yard design information is consistently structured and retrievable.

#### Acceptance Criteria

1. THE Server SHALL represent each Design with a unique string ID, a name, a Postcode, a North_Angle in decimal degrees (0–359 inclusive), a Lot_Boundary polygon (list of at least three (x, y) points in metres), zero or more Structures, zero or more Beds, and zero or more Plant_Placements.
2. THE Server SHALL represent each Bed with a unique string ID, a name, a polygon (list of at least three (x, y) points in metres), and a surface type of exactly one of: `lawn`, `mulch`, or `gravel`.
3. THE Server SHALL represent each Plant_Placement with a unique string ID, a plant species ID string, a bed ID string that references an existing Bed within the same Design, a position (x, y) in metres, and a mature spread in metres in the range 0.01 to 150 inclusive.
4. THE Server SHALL represent each Structure with a unique string ID, a name, a type of exactly one of: `house`, `shed`, or `fence`, and a polygon (list of at least three (x, y) points in metres).
5. THE Server SHALL generate all IDs using a collision-resistant algorithm (such as UUID v4) to ensure uniqueness across designs.

### Requirement 2: JSON File Persistence

**User Story:** As a developer running the server locally, I want designs saved as JSON files in a data folder, so that designs survive server restarts without a database.

#### Acceptance Criteria

1. THE Server SHALL store each Design as a separate JSON file named `{design_id}.json` in the Data_Folder.
2. WHEN the Server starts, THE Server SHALL create the Data_Folder at the default path `./data` relative to the Server's working directory if it does not already exist.
3. WHEN a Design is created or modified, THE Server SHALL write the updated Design JSON to the corresponding file before returning a response.
4. IF a write to the Data_Folder fails, THEN THE Server SHALL return an error response containing a human-readable description of the failure.
5. WHEN the Server reads a Design from disk, THE Server SHALL parse the JSON and validate it against the Design schema before returning the Design.
6. IF the JSON file for a requested Design fails to parse or fails Design schema validation, THEN THE Server SHALL return an error response indicating the file is corrupt or invalid without modifying the file.
7. IF the JSON file for a requested Design does not exist or cannot be read, THEN THE Server SHALL return an error response indicating the Design was not found.

### Requirement 3: `get_design` Tool

**User Story:** As an AI assistant, I want to retrieve a full design by ID, so that I can inspect the current state of a yard before suggesting changes.

#### Acceptance Criteria

1. WHEN `get_design` is called with a valid `design_id`, THE Server SHALL return a JSON object containing the Design's id, name, postcode, northAngle, lotBoundary, structures, beds, and plantPlacements fields.
2. IF `design_id` is missing, not a string, or a string containing only whitespace, THEN THE Validator SHALL return a validation error indicating the missing or invalid field.
3. IF no Design file exists for the given `design_id`, THEN THE Server SHALL return an error response indicating the design was not found.

### Requirement 4: `create_design` Tool

**User Story:** As a landscape designer, I want to create a new yard design with a name, postcode, and lot boundary, so that I have a blank canvas to start placing structures and beds.

#### Acceptance Criteria

1. WHEN `create_design` is called with a valid `name`, `postcode`, and `lot_boundary`, THE Server SHALL create a new Design with a unique generated ID, an empty Structures list, an empty Beds list, an empty Plant_Placements list, and a North_Angle of 0, then return the complete Design object containing all of those fields.
2. IF `name` is missing or is not a non-empty string, THEN THE Validator SHALL reject the call and return an error response that identifies the `name` field as invalid.
3. IF `postcode` is not a string of exactly four ASCII digits (leading zeros preserved, e.g. "0800"), THEN THE Validator SHALL reject the call and return an error response that identifies the `postcode` field as invalid.
4. IF `lot_boundary` contains fewer than 3 or more than 10,000 coordinate points, THEN THE Validator SHALL reject the call and return an error response stating that the polygon boundary must contain between 3 and 10,000 points.
5. IF any point in `lot_boundary` is not a pair of finite numbers, THEN THE Validator SHALL reject the call and return an error response that identifies the invalid point by its index in the list.

### Requirement 5: `add_bed` Tool

**User Story:** As a landscape designer, I want to add a named planting bed to a design, so that I can define planting areas within the yard.

#### Acceptance Criteria

1. WHEN `add_bed` is called with a `design_id` corresponding to an existing Design, a non-empty `name` of 1–100 characters that is unique within the Design, a `polygon` of 3–1000 (x, y) points, a `surface` of `lawn`, `mulch`, or `gravel`, and the polygon is entirely within or touching the boundary of the Lot_Boundary and does not share interior area with any Structure, THE Server SHALL add the Bed to the Design, persist the updated Design, and return the updated Design object.
2. IF `surface` is not one of `lawn`, `mulch`, or `gravel`, THEN THE Validator SHALL return a validation error naming the `surface` field and listing the accepted values.
3. IF the bed `polygon` contains fewer than three or more than 1000 (x, y) points, THEN THE Validator SHALL return a validation error stating the required polygon point count range of 3 to 1000.
4. IF the bed polygon is not entirely within or touching the boundary of the Lot_Boundary, THEN THE Server SHALL return a warning message stating that the bed extends outside the lot boundary, without adding the Bed to the Design.
5. IF the bed polygon shares interior area with any Structure polygon, THEN THE Server SHALL return a warning message identifying the name of the conflicting Structure, without adding the Bed to the Design.
6. IF `design_id` does not correspond to an existing Design, THEN THE Server SHALL return an error indicating the design was not found.
7. THE Geometry_Engine SHALL determine containment and overlap using closed-polygon semantics (first point equals last point semantically), where containment requires all points and edges of the bed polygon to lie within or on the boundary of the Lot_Boundary, and overlap is defined as a non-zero shared interior area between the bed polygon and a Structure polygon.
8. IF the `name` is empty or exceeds 100 characters, THEN THE Validator SHALL return a validation error naming the `name` field and stating the required length of 1 to 100 characters.
9. IF the bed `name` is identical to the name of an existing Bed within the same Design, THEN THE Server SHALL return an error indicating that a bed with that name already exists in the Design, without adding the Bed.

### Requirement 6: `remove_item` Tool

**User Story:** As a landscape designer, I want to remove a bed or plant placement from a design by ID, so that I can correct mistakes without recreating the whole design.

#### Acceptance Criteria

1. WHEN `remove_item` is called with a valid `design_id` and `item_id` that matches a Bed in the Design, THE Server SHALL atomically remove that Bed and all Plant_Placements whose `bed_id` matches the removed Bed's ID, persist the updated Design, and return the updated Design object.
2. WHEN `remove_item` is called with a valid `design_id` and `item_id` that matches a Plant_Placement in the Design, THE Server SHALL remove that Plant_Placement, persist the updated Design, and return the updated Design object.
3. IF `design_id` does not correspond to an existing Design, THEN THE Server SHALL return an error indicating the design was not found, regardless of the value of `item_id`.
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
2. WHEN a tool input fails validation, THE Server SHALL return a structured error response that identifies the specific field name and the constraint that was violated, without executing any business logic.
3. WHEN a geometry rule is violated (bed polygon extends outside the lot boundary, or bed polygon shares interior area with a Structure), THE Server SHALL return a warning string in the tool response that names the violated rule and is at most 200 characters.
4. THE Server SHALL never return an empty response body or a response body that lacks both an error field and a result field for any failure mode covered by these requirements.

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

### Requirement 11: Kiro Connection README

**User Story:** As a developer, I want a README section explaining how to connect the server to Kiro, so that I can integrate it in minutes without guessing at configuration.

#### Acceptance Criteria

1. THE README SHALL include a section titled "Connecting to Kiro" that provides the exact JSON configuration block, including the `command`, `args`, and transport fields, to add to the Kiro MCP settings file.
2. THE README SHALL document the `build` command (e.g., `npm run build`) and the `start` command (e.g., `node dist/index.js`) needed to compile and run the server.
3. THE README SHALL list all available tools (`get_design`, `create_design`, `add_bed`, `remove_item`) and the `design://` resource with a one-line description of each.
4. THE README SHALL state that the server uses stdio transport, and explain that the MCP client is responsible for launching the server as a child process and communicating via its stdin/stdout — no port or network address is required.
