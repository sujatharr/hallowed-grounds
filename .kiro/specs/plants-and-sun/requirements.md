# Requirements Document

## Introduction

This feature adds plants and sun to Hallowed Grounds. It gives the project a committed catalogue of about 40 plants suited to Brisbane's subtropical climate, a sun-hours engine that accounts for shade from structures, and three groundskeeper tools to suggest, place and check plants. It also adds a warnings list, plant circles and a shopping list to the web app.

It changes three existing parts of the project:

- **MCP server** (repo root `src/`): adds `src/plants/` (the catalogue, the `PlantCatalogue` interface and the location lookup) and `src/sun/` (pure sun and shade functions). It adds the tools `suggest_plants`, `place_plant`, `check_design` and `set_pets` in `src/server.ts`, and an optional `has_pets` input on `create_design`. `Design.plantPlacements` already exists in `src/types.ts` with `id`, `plantId`, `bedId`, `position` and `spread`. This feature fills it. It also adds an optional `hasPets` boolean to `Design` in `src/types.ts` and `src/schema.ts`, and replaces the plant `toxicToPets` boolean with a Pet_Status record checked against the ASPCA. Geometry uses the helpers in `src/geometry.ts`. Enclosure types and Effective_Height come from `src/types.ts` and `src/structureHeight.ts`.
- **Backend** (`backend/`): adds the four tools to `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`, adds `GET /api/designs/:id/check` and `PUT /api/designs/:id/pets` in `backend/src/routes/designs.ts`, extends the system prompt in `backend/src/claude/systemPrompt.ts` and adds eval cases to `backend/evals.md`.
- **Web app** (`frontend/`): `PlanView` draws plant circles, with a skull mark on circles that have a `pet_toxic` Warning. A new `frontend/src/plants/` folder holds the warnings list and the shopping list. The design header in `frontend/src/header/` gets a "Pets" checkbox. The frontend keeps its own copy of the wire types in `frontend/src/api/types.ts` and its own pure logic, and imports nothing from outside `frontend/`. Colours, fonts and spacing are CSS variables in `frontend/src/styles/theme.css`.

All geometry uses the project coordinate convention: units are metres, (0,0) is the bottom-left of the lot as drawn, x increases right, y increases up the page, and `northAngle` is the number of degrees clockwise from the top of the page to true north. Left, right, up and down always mean the page.

The catalogue file lives at `src/plants/catalogue.json`, committed to the repo. It is not placed in `data/`, which is gitignored.

Out of scope: watering schedules, costs, soil, 3D drawing, plant images, and the haunted wilting effect (a later spec).

## Glossary

- **Server**: The Hallowed Grounds MCP server process in the repo root `src/`.
- **Design**: The stored yard design object with `id`, `name`, `postcode`, `northAngle`, `lotBoundary`, `structures`, `beds`, `plantPlacements` and an optional `hasPets`.
- **Has_Pets**: The optional boolean `hasPets` of a Design. It means the user has pets. A Design with no `hasPets` is treated as having `hasPets` false.
- **Bed**: An entry in `Design.beds`, with `id`, `name`, `polygon`, `surface` and an optional `enclosureId`.
- **Structure**: An entry in `Design.structures`, with an optional `height`.
- **Enclosure**: A Structure of type `netted_enclosure`, `shade_house` or `glasshouse`.
- **Effective_Height**: The Structure's `height` when present, else the default height for its type, as computed by `resolveHeight` in `src/structureHeight.ts`.
- **Plant_Placement**: An entry in `Design.plantPlacements`. Its `position` is the circle centre in metres, `bedId` names its Bed and `spread` is the circle diameter in metres.
- **Plant_Circle**: The circle of a Plant_Placement, centred on `position` with diameter equal to `spread`.
- **Plant**: An entry in the Catalogue.
- **Catalogue**: The list of Plants stored in `src/plants/catalogue.json`.
- **Plant_Catalogue**: The TypeScript interface with `getPlant(id)` and `searchPlants(query)`, through which all other code reads the Catalogue.
- **Json_Plant_Catalogue**: The implementation of Plant_Catalogue backed by `src/plants/catalogue.json`.
- **Category**: The single main classification of a Plant: `herb`, `vegetable`, `fruit`, `flowering`, `native`, `shrub`, `groundcover` or `shade`.
- **Tag**: A secondary label on a Plant: `fragrant`, `flowering`, `fruiting`, `edible`, `bee_friendly`, `bird_friendly` or `native`.
- **Sun_Class**: A Plant's `sun` value: `full` (6 or more sun hours), `part` (3 to 6 sun hours) or `shade` (under 3 sun hours).
- **Sun_Band**: The range of daily sun hours of a Sun_Class: 6 to 24 for `full`, 3 to 6 for `part`, 0 to 3 for `shade`.
- **Pet_Status**: A Plant's `toxicToPets` object with `status`, `note`, `checkedAgainst` and `checkedOn`. `status` is `toxic`, `non_toxic` or `not_listed`. `not_listed` means the ASPCA list has no entry for the Plant.
- **ASPCA_Source**: A URL whose scheme is `https` and whose host is `www.aspca.org` or `aspca.org`.
- **Verified_Flag**: A Plant's `verified` boolean. `true` means the Plant's Pet_Status has been checked against the ASPCA list, including the case where the check found no entry (`not_listed`).
- **Location**: A latitude and longitude derived from a Design's `postcode`.
- **Location_Lookup**: The pure function that maps a postcode to a Location.
- **Sun_Engine**: The pure functions in `src/sun/` that compute sun direction, shadows and sun hours.
- **Sun_Sample**: One sun position (azimuth and altitude) computed for a 30-minute step of a date.
- **Page_Direction**: A direction on the page, after converting a compass direction using `northAngle`.
- **Shadow_Polygon**: The ground area shaded by a Structure at one Sun_Sample.
- **Sample_Points**: The points used to measure a Bed: the Bed polygon corners plus an interior grid.
- **Transmission**: The fraction of sun let through an Enclosure: 0.5 for `shade_house`, 0.9 for `netted_enclosure`, 1.0 for `glasshouse`.
- **Sun_Hours**: For a point, the number of hours in the date during which the sun is up and the point is in no Shadow_Polygon, weighted by Transmission when the point lies inside an Enclosure. For a Bed, the average of Sun_Hours over its Sample_Points.
- **Analysis_Date**: A calendar date used for Sun_Hours. The defaults are 21 December (summer), 21 March and 21 June (winter).
- **Summer_Hours**: Bed Sun_Hours on 21 December. **Winter_Hours**: Bed Sun_Hours on 21 June.
- **Warning**: A structured object with `plantId`, `kind`, `message` and an optional `detail`. `kind` is one of `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted` or `possum`. `detail` is a string that adds information to the `message`; only `pet_unlisted` Warnings carry it.
- **Pet_Unlisted_Text**: The fixed text "No ASPCA data — check with your vet", which is the whole `message` of every `pet_unlisted` Warning.
- **Design_Snapshot**: The JSON copy of the Design that `buildSystemPrompt` embeds in the System_Prompt, built in `backend/src/claude/systemPrompt.ts` from the Design that `backend/src/routes/chat.ts` reads with `get_design`.
- **Check_Result**: The output of `check_design`: per-Bed Summer_Hours and Winter_Hours, and the list of Warnings.
- **Overlap_Fraction**: For two Plant_Circles, the area of their intersection divided by the area of the smaller circle.
- **Operations**: The pure placement functions in `src/operations.ts`.
- **Error_Result**: An MCP tool result with `isError` true and a text content block holding a message the AI can act on.
- **Groundskeeper**: The AI assistant in `backend/` that edits a Design through MCP tools.
- **Tool_Allowlist**: `DEFAULT_TOOL_ALLOWLIST` in `backend/src/config.ts`.
- **System_Prompt**: The text built by `buildSystemPrompt` in `backend/src/claude/systemPrompt.ts`.
- **Eval_File**: `backend/evals.md`.
- **Check_Endpoint**: The backend route `GET /api/designs/:id/check`.
- **Pets_Endpoint**: The backend route `PUT /api/designs/:id/pets`, with body `{ hasPets: boolean }`.
- **Set_Pets_Tool**: The Server tool `set_pets`, with inputs `design_id` and `has_pets`.
- **Api_Client**: The frontend module in `frontend/src/api/` that calls the backend.
- **Plan_View**: The `PlanView` component in `frontend/src/plan/PlanView.tsx`.
- **Warnings_Panel**: The web app panel that lists Warnings and per-Bed Sun_Hours.
- **Skull_Mark**: The mark, an inline SVG or text glyph with the text alternative "toxic to pets", that shows a `pet_toxic` Warning on a Plant_Circle and on a Warnings_Panel row.
- **Warning_Mark**: The ordinary "!" mark that shows any Warning that is not shown by the Skull_Mark.
- **Pets_Checkbox**: The checkbox labelled "Pets" in the design header (`frontend/src/header/`) that shows and sets `hasPets`.
- **Shopping_List_Panel**: The web app panel titled "Shopping list".
- **Nursery_Link**: The link in the Shopping_List_Panel whose text is "Find nurseries near <postcode>".

## Requirements

### Requirement 1: Plant catalogue data

**User Story:** As a Brisbane gardener, I want a catalogue of plants that suit my climate, so that the groundskeeper recommends only plants that can grow here.

#### Acceptance Criteria

1. THE Catalogue SHALL be stored in the committed file `src/plants/catalogue.json` and SHALL NOT be stored under `data/`.
2. THE Catalogue SHALL contain between 36 and 44 Plants suited to Brisbane's subtropical climate.
3. THE Catalogue SHALL contain at least 4 Plants in each of the Categories `herb`, `vegetable`, `native`, `shrub` and `groundcover`, and at least 3 Plants in each of the Categories `fruit`, `flowering` and `shade`.
4. THE Catalogue SHALL contain at least 4 Plants that carry the Tag `fragrant`, at least 4 that carry `fruiting` and at least 4 that carry `flowering`.
5. THE Catalogue SHALL store for each Plant the fields `id`, `commonName`, `botanicalName`, `category`, `sun`, `matureSpread`, `matureHeight`, `water`, `edible`, `toxicToPets`, `possumFavourite`, `brisbaneNotes`, `sources`, `verified` and `tags`.
6. THE Catalogue SHALL give each Plant a unique `id` made of lowercase letters, digits and underscores, and a non-empty `commonName` and `botanicalName`.
7. THE Catalogue SHALL give each Plant exactly one `category` from the Category values and a `tags` array whose items come from the Tag values with no duplicates.
8. THE Catalogue SHALL give each Plant a `sun` value from `full`, `part` and `shade`, and a `water` value from `low`, `medium` and `high`.
9. THE Catalogue SHALL give each Plant a `matureSpread` and a `matureHeight` that are finite numbers greater than 0, in metres.
10. THE Catalogue SHALL store `toxicToPets` as an object with a `status` of `toxic`, `non_toxic` or `not_listed`, a `note` string of 1 to 200 characters, a `checkedAgainst` equal to `"ASPCA"`, and a `checkedOn` string in the form `YYYY-MM-DD` that is a real calendar date.
11. WHERE a Plant has `toxicToPets.status` of `toxic` or `non_toxic`, THE Catalogue SHALL list at least one ASPCA_Source in that Plant's `sources`.
12. THE Catalogue SHALL store `sources` as an array of absolute `https` URLs and SHALL list at least one source for every Plant, whatever its `toxicToPets.status`.
13. THE Catalogue SHALL set `verified` to `true` on a Plant only when that Plant's Pet_Status has been checked against the ASPCA list, and `verified` `true` SHALL carry no other meaning.
14. THE Catalogue SHALL give a Plant the Tag `edible` if and only if that Plant's `edible` field is true.
15. THE Catalogue SHALL give a Plant the Tag `native` if and only if that Plant's Category is `native` or the Plant is native to Australia.
16. WHEN the Server starts, THE Json_Plant_Catalogue SHALL validate every Plant against these rules and SHALL fail startup with a message naming the first invalid Plant `id` and field.
17. WHERE a Plant has `toxicToPets.status` of `not_listed`, THE Catalogue SHALL accept that Plant without an ASPCA_Source in its `sources`, provided it meets criterion 12.

### Requirement 2: Plant catalogue interface

**User Story:** As a developer, I want all plant lookups to go through one interface, so that the catalogue can move to a database later without other code changing.

#### Acceptance Criteria

1. THE Server SHALL define a Plant_Catalogue interface with the methods `getPlant(id)` and `searchPlants(query)`.
2. WHEN `getPlant` receives the `id` of a Plant, THE Plant_Catalogue SHALL return that Plant.
3. IF `getPlant` receives an `id` that matches no Plant, THEN THE Plant_Catalogue SHALL return `undefined`.
4. WHEN `searchPlants` receives a query, THE Plant_Catalogue SHALL return exactly the Plants that satisfy every field of the query, where the query fields are `sun`, `category`, `tags` (every listed Tag must be present), `petSafe`, `edible`, `native`, `lowWater` and a `maxSpread` in metres, and where `petSafe` true selects only Plants whose `toxicToPets.status` is `non_toxic`.
5. WHEN `searchPlants` receives an empty query, THE Plant_Catalogue SHALL return every Plant in `id` order.
6. THE Server SHALL read the Catalogue only through the Plant_Catalogue interface, and only the Json_Plant_Catalogue SHALL read `src/plants/catalogue.json`.
7. THE Server tools `suggest_plants`, `place_plant` and `check_design` SHALL receive a Plant_Catalogue instance through dependency injection, so that tests can supply an in-memory implementation.
8. FOR ALL Plants returned by `searchPlants` for any query, `getPlant` with that Plant's `id` SHALL return an equal Plant (round-trip property).

### Requirement 3: Location from postcode

**User Story:** As a user, I want the app to work out where my yard is from its postcode, so that sun angles match my location.

#### Acceptance Criteria

1. WHEN the Location_Lookup receives a postcode from 4000 to 4179 inclusive, THE Location_Lookup SHALL return the Brisbane latitude and longitude.
2. WHEN the Location_Lookup receives any other four-digit postcode, THE Location_Lookup SHALL return the latitude and longitude of the capital city of the state or territory whose postcode range contains it, using these ranges: NSW 1000–2599 and 2619–2899 and 2921–2999, ACT 2600–2618 and 2900–2920, VIC 3000–3999 and 8000–8999, QLD 4000–4999 and 9000–9999, SA 5000–5999, WA 6000–6999, TAS 7000–7999, NT 800–899 and 900–999.
3. IF the postcode is not four digits in a known range, THEN THE Location_Lookup SHALL return the Brisbane latitude and longitude and SHALL flag the result as a fallback.
4. THE Location_Lookup SHALL be a pure function that reads no files and makes no network calls.
5. THE Server SHALL state in the description of `suggest_plants` and `check_design` that the Location is approximate and is the state capital for the postcode range, and Brisbane for postcodes 4000 to 4179.
6. FOR ALL postcodes from 4000 to 4179, THE Location_Lookup SHALL return a Location with a latitude between -28 and -26 and a longitude between 152 and 154.

### Requirement 4: Sun position and direction conversion

**User Story:** As a developer, I want sun direction and altitude for each half hour of a day, so that shadows can be computed from real sun positions.

#### Acceptance Criteria

1. THE Sun_Engine SHALL use a sun-position library to compute Sun_Samples every 30 minutes across the 24 hours of an Analysis_Date in the local day at the Location, giving 48 Sun_Samples, where the local day uses an offset of UTC+10 with no daylight saving for Brisbane and an offset of the Location longitude divided by 15 hours for every other Location.
2. THE Sun_Engine SHALL give each Sun_Sample an altitude in degrees and a compass azimuth in degrees measured clockwise from true north.
3. WHEN the Sun_Engine converts a compass azimuth to a Page_Direction, THE Sun_Engine SHALL use `northAngle` so that the page direction angle clockwise from the top of the page equals the compass azimuth plus `northAngle`, normalised to 0 to 360 degrees.
4. WHEN `northAngle` is 0, THE Sun_Engine SHALL give a compass azimuth of 0 (north) a Page_Direction pointing to the top of the page.
5. WHEN `northAngle` is 90, THE Sun_Engine SHALL give compass north a Page_Direction pointing to the right of the page, and compass east a Page_Direction pointing to the bottom of the page.
6. THE Sun_Engine SHALL treat a Sun_Sample as sun-up only when its altitude is greater than 0 degrees.
7. THE Sun_Engine SHALL return the default Analysis_Dates 21 December, 21 March and 21 June in the southern hemisphere, for the year given by the caller.
8. THE Sun_Engine SHALL be implemented as pure functions that read no files and make no network calls.
9. FOR ALL compass azimuths and all `northAngle` values from 0 to 359, converting an azimuth to a Page_Direction and then subtracting `northAngle` SHALL return the original azimuth, modulo 360 (round-trip property).

### Requirement 5: Structure shadows

**User Story:** As a homeowner, I want a tall house to shade the beds behind it, so that the plant advice reflects real shade.

#### Acceptance Criteria

1. WHEN a Sun_Sample is sun-up, THE Sun_Engine SHALL compute the Shadow_Polygon of a Structure by projecting each vertex of the Structure's polygon away from the sun in the Page_Direction, by a distance of Effective_Height divided by the tangent of the altitude, and taking the area swept between the polygon and its projection.
2. THE Sun_Engine SHALL use the Effective_Height of each Structure and not only the stored `height`.
3. WHEN a Structure has an Effective_Height of 0, THE Sun_Engine SHALL give that Structure an empty Shadow_Polygon.
4. WHEN the sun is down at a Sun_Sample, THE Sun_Engine SHALL compute no Shadow_Polygons for that Sun_Sample.
5. WHEN the altitude is below 1 degree, THE Sun_Engine SHALL cap the shadow length at 200 metres.
6. THE Sun_Engine SHALL compute Shadow_Polygons for Structures of every type except Enclosures, and SHALL treat each Enclosure through its Transmission and not through a Shadow_Polygon.
7. FOR ALL Structures and Sun_Samples, every point of the Structure's own polygon SHALL lie inside or on the boundary of its Shadow_Polygon at that Sun_Sample (invariant property).
8. FOR ALL Sun_Samples, a Structure's Shadow_Polygon SHALL lie on the side of the Structure that faces away from the sun, so that the dot product of the offset from the Structure centroid to any shadow-tip vertex and the sun Page_Direction is not greater than 0.

### Requirement 6: Point and bed sun hours

**User Story:** As a gardener, I want sun hours per bed for summer and winter, so that I can pick plants that will thrive.

#### Acceptance Criteria

1. WHEN the sun is up at a Sun_Sample and the point lies in no Shadow_Polygon, THE Sun_Engine SHALL count that Sun_Sample as sunlit for the point.
2. THE Sun_Engine SHALL compute Sun_Hours for a point as the number of sunlit Sun_Samples multiplied by 0.5 hours, multiplied by the Transmission of the Enclosure that contains the point, or by 1 when no Enclosure contains the point.
3. THE Sun_Engine SHALL use as Transmission 0.5 for `shade_house`, 0.9 for `netted_enclosure` and 1.0 for `glasshouse`.
4. THE Sun_Engine SHALL compute Sample_Points for a Bed as every vertex of the Bed polygon plus the points of a regular interior grid with a spacing of at most 0.5 metres, keeping only grid points inside the Bed polygon.
5. WHEN a Bed polygon is so small that the grid has no interior point, THE Sun_Engine SHALL use the Bed polygon centroid as an additional Sample_Point.
6. THE Sun_Engine SHALL compute the Sun_Hours of a Bed as the average of the Sun_Hours of its Sample_Points.
7. THE Sun_Engine SHALL compute Summer_Hours and Winter_Hours for a Bed from Analysis_Dates 21 December and 21 June.
8. FOR ALL Designs, Beds and Analysis_Dates, THE Sun_Engine SHALL return Sun_Hours between 0 and 24 inclusive (invariant property).
9. WHEN a Bed lies on the side of a house that faces away from the winter sun, THE Sun_Engine SHALL give that Bed fewer Winter_Hours than the same Bed in a Design with no house.
10. WHEN the `northAngle` of a Design changes and the Structures and Beds stay the same, THE Sun_Engine SHALL move each Shadow_Polygon to the side of its Structure that faces away from the sun for the new Page_Direction.
11. FOR ALL Designs without Enclosures, Sun_Hours of a Bed SHALL be less than or equal to the Sun_Hours of the same Bed in the same Design with all Structures removed (metamorphic property).

### Requirement 7: suggest_plants tool

**User Story:** As a homeowner, I want ranked plant suggestions for a specific bed, so that I buy plants that fit its sun and size.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `suggest_plants` with the inputs `design_id` and `bed_id`, and the optional inputs `pet_safe`, `edible`, `native` and `low_water` (booleans) and `tags` (an array of Tag values).
2. THE Server SHALL mark `suggest_plants` with the annotation `readOnlyHint` true.
3. IF `design_id` is not a lowercase UUID v4 string, THEN THE Server SHALL return an Error_Result naming the `design_id` field.
4. IF no Design exists for `design_id`, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`
5. IF the Design has no Bed with the id `bed_id`, THEN THE Server SHALL return an Error_Result that names `bed_id` and lists the Bed ids of the Design.
6. IF `tags` contains a value that is not a Tag, THEN THE Server SHALL return an Error_Result naming `tags` and listing the accepted Tag values.
7. WHERE `pet_safe` is true, THE Server SHALL return only Plants whose `toxicToPets.status` is `non_toxic`, and SHALL exclude Plants whose status is `toxic` and Plants whose status is `not_listed`.
8. WHERE `edible` is true, THE Server SHALL return only Plants whose `edible` field is true.
9. WHERE `native` is true, THE Server SHALL return only Plants that carry the Tag `native`.
10. WHERE `low_water` is true, THE Server SHALL return only Plants whose `water` is `low`.
11. WHERE `tags` is given, THE Server SHALL return only Plants that carry every listed Tag.
12. THE Server SHALL return each suggested Plant with its `id`, `commonName`, `botanicalName`, `category`, `sun`, `matureSpread`, `toxicToPets`, `possumFavourite`, `verified`, a numeric `score` and a `fit` object holding `sunFit` and `sizeFit`.
13. THE Server SHALL give each suggested Plant a `sunFit` of `good` when both Summer_Hours and Winter_Hours of the Bed are within 1 hour of the Plant's Sun_Band, `marginal` when only one of them is, and exclude the Plant when neither is.
14. THE Server SHALL give each suggested Plant a `sizeFit` of `fits` when a circle of diameter `matureSpread` fits inside the Bed polygon, and exclude Plants whose `matureSpread` circle cannot fit inside the Bed polygon.
15. THE Server SHALL order suggestions by `score` from highest to lowest, with `good` sun fit scoring higher than `marginal`, and break ties by `id` in ascending order.
16. THE Server SHALL include in the result the Bed's Summer_Hours and Winter_Hours and the Location used.
17. THE Server SHALL describe in the `suggest_plants` tool description that the results come from the Catalogue, that `verified` true means the pet status was checked against the ASPCA list, that `pet_safe` true returns only Plants with status `non_toxic`, and that the Location is approximate (Requirement 3, criterion 5).
18. WHEN `suggest_plants` succeeds, THE Server SHALL return a Success_Result and leave the stored Design unchanged.
19. THE Server SHALL limit the result to the 10 highest-scoring Plants.

### Requirement 8: place_plant tool

**User Story:** As a homeowner, I want to place a plant in a bed at a position, so that the design shows what I plan to plant.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `place_plant` with the inputs `design_id`, `bed_id`, `plant_id` and `position`, where `position` is a pair `[x, y]` of finite numbers in metres using the project coordinate convention.
2. THE Server SHALL describe `position` in the `place_plant` tool description as the centre of the Plant_Circle in metres, with (0,0) at the bottom-left of the lot, x to the right and y up the page.
3. THE Server SHALL NOT mark `place_plant` with `readOnlyHint`.
4. IF `design_id` is not a lowercase UUID v4 string, THEN THE Validator SHALL return an Error_Result naming the `design_id` field.
5. IF `position` is not an array of exactly 2 finite numbers, THEN THE Validator SHALL return an Error_Result naming the `position` field.
6. IF no Design exists for `design_id`, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`
7. IF the Design has no Bed with the id `bed_id`, THEN THE Operations SHALL reject the placement with a message naming `bed_id` and listing the Bed ids.
8. IF the Catalogue has no Plant with the id `plant_id`, THEN THE Operations SHALL reject the placement with a message naming `plant_id`.
9. IF the Plant_Circle does not lie entirely inside or on the boundary of the Bed polygon, THEN THE Operations SHALL reject the placement with a message that names the Bed and states the overshoot in metres rounded to 2 decimal places.
10. IF the Plant_Circle has an Overlap_Fraction greater than 0.2 with the Plant_Circle of another Plant_Placement in the same Design, THEN THE Operations SHALL reject the placement with a message that names the other plant and states the overlap as a percentage rounded to the nearest whole number.
11. WHEN an Overlap_Fraction is 0.2 or less, THE Operations SHALL accept the placement.
12. WHEN a placement is accepted, THE Operations SHALL add a Plant_Placement with a new id in the format used for other ids, the given `plant_id`, `bed_id` and `position`, and a `spread` equal to the Plant's `matureSpread`.
13. WHEN a placement is accepted, THE Server SHALL persist the updated Design and return the complete Design as a Success_Result.
14. WHEN a placement is rejected, THE Server SHALL return an Error_Result containing the message, leave the stored Design unchanged, and send no resource list changed notification.
15. WHEN a placement is accepted, THE Server SHALL send a resource list changed notification, as `add_bed` does.
16. WHEN a placement is rejected, THE Operations SHALL report the first rule violated, checking the rules in this order: Bed, Plant, containment in the Bed, overlap with other plants.
17. IF a Plant has `matureSpread` too large to fit inside the Bed at any position, THEN THE Operations SHALL reject the placement with a message that states the Plant's `matureSpread` and the Bed's largest inscribed circle diameter, rounded to 2 decimal places. THE Operations MAY compute the Bed's largest inscribed circle diameter as an approximation that is within 0.1 metres of the exact value.
18. THE Operations SHALL produce every rejection message with a length of at most 200 characters, truncating long names as the existing messages do.
19. WHEN a placement is accepted, THE Server SHALL include in the Success_Result the Warnings from the Check_Result that concern the new Plant_Placement.
20. THE Server SHALL describe in the `place_plant` tool description that placement is validated like `add_bed`, that the Plant_Circle must lie inside the Bed, and that the Plant_Circle may overlap another by at most 20% of the smaller circle's area.

### Requirement 9: check_design tool and Check_Result

**User Story:** As a homeowner, I want a single check that tells me which plants will struggle and why, so that I can fix the design before I buy.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `check_design` with the input `design_id`.
2. THE Server SHALL mark `check_design` with the annotations `readOnlyHint` true and `idempotentHint` true.
3. IF `design_id` is not a lowercase UUID v4 string, THEN THE Validator SHALL return an Error_Result naming the `design_id` field.
4. IF no Design exists for `design_id`, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`
5. THE Server SHALL return in the Check_Result, for every Bed, the Bed `id`, `name`, Summer_Hours, Winter_Hours and `enclosureId` when present.
6. THE Server SHALL return Warnings as structured data, each with a string `plantId`, a `kind` from `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted` and `possum`, and a non-empty `message` of at most 200 characters, plus the `placementId` and `bedId` of the Plant_Placement concerned, and an optional string `detail` as set by criterion 22.
7. IF the Summer_Hours of a Bed exceed the upper limit of a placed Plant's Sun_Band by more than 1 hour, THEN THE Server SHALL return a `scorch` Warning for that Plant_Placement with a message that includes the words "will scorch".
8. IF the lower of the Summer_Hours and the Winter_Hours of a Bed is below the lower limit of a placed Plant's Sun_Band by more than 1 hour, THEN THE Server SHALL return a `sulk` Warning for that Plant_Placement with a message that includes the words "will sulk".
9. IF the Plant_Circle of a Plant_Placement has an Overlap_Fraction greater than 0.2 with the Plant_Circle of another Plant_Placement, THEN THE Server SHALL return a `crowding` Warning for each of the two Plant_Placements.
10. IF a placed Plant has `toxicToPets.status` of `toxic`, THEN THE Server SHALL return a `pet_toxic` Warning for that Plant_Placement that includes the Plant's toxicity `note`, whether or not the Design has `hasPets` true.
11. IF a placed Plant has `possumFavourite` true and its Bed has no `enclosureId`, THEN THE Server SHALL return a `possum` Warning for that Plant_Placement.
12. IF a Plant_Placement refers to a `plantId` that is not in the Catalogue, THEN THE Server SHALL skip the Plant-specific Warnings for it, list the unknown `plantId` in an `unknownPlantIds` array of the Check_Result, and compute crowding for it from its stored `spread`.
13. WHEN a Bed has an `enclosureId`, THE Server SHALL compute that Bed's Sun_Hours with the Transmission of that Enclosure.
14. WHEN `check_design` succeeds, THE Server SHALL return a Success_Result with the Check_Result in `structuredContent` and leave the stored Design unchanged.
15. THE Server SHALL order Warnings by `placementId` in ascending order and then by `kind` in the order `scorch`, `sulk`, `crowding`, `pet_toxic`, `pet_unlisted`, `possum`.
16. THE Server SHALL include the Location used and a flag stating whether it is a fallback in the Check_Result.
17. THE Server SHALL describe in the `check_design` tool description that the Location is approximate (Requirement 3, criterion 5), and that Sun_Hours include shade from Structures and the Transmission of Enclosures.
18. THE Server SHALL compute the Check_Result by a pure function of the Design, the Plant_Catalogue and the year, so that two calls with the same inputs return equal results.
19. FOR ALL Designs with no Plant_Placements, THE Server SHALL return an empty list of Warnings.
20. THE Server SHALL return in the Check_Result a `plants` map from `plantId` to `commonName` and `botanicalName` for every Plant used by a Plant_Placement in the Design that is in the Catalogue.
21. IF a placed Plant has `toxicToPets.status` of `not_listed` and the Design has `hasPets` true, THEN THE Server SHALL return a `pet_unlisted` Warning for that Plant_Placement whose `message` is the Pet_Unlisted_Text.
22. WHEN the Server builds a `pet_unlisted` Warning, THE Server SHALL set its `message` to the Pet_Unlisted_Text exactly and its `detail` to the Plant's `toxicToPets.note` as stored, without truncating, dropping or changing the note. The note is 1 to 200 characters by Requirement 1, criterion 10.
23. WHILE the Design has `hasPets` false or has no `hasPets`, THE Server SHALL return no `pet_unlisted` Warning for any Plant_Placement.
24. WHILE a placed Plant has `toxicToPets.status` of `non_toxic`, THE Server SHALL return no `pet_toxic` and no `pet_unlisted` Warning for that Plant_Placement.
25. THE Server SHALL leave `detail` unset on every Warning whose `kind` is not `pet_unlisted`, and a `pet_toxic` Warning SHALL keep the Plant's `note` in its `message` as in criterion 10.

### Requirement 10: Server registration and descriptions

**User Story:** As an AI assistant, I want clear tool descriptions and annotations, so that I use the plant tools correctly.

#### Acceptance Criteria

1. THE Server SHALL list `suggest_plants`, `place_plant`, `check_design` and `set_pets` in its tool list, each with an input schema that includes `design_id`.
2. THE Server SHALL give `suggest_plants` and `check_design` the annotation `readOnlyHint` true.
3. THE Server SHALL update the `remove_item` tool description to state that removing a Bed also removes its Plant_Placements, and that a Plant_Placement can be removed by its id.
4. THE Server SHALL return the complete Design, including `plantPlacements`, in every Success_Result that returns a Design.
5. WHEN a stored Design file has Plant_Placements, THE Server SHALL load the Design without error.

### Requirement 11: Backend tool allowlist and check endpoint

**User Story:** As a user, I want the groundskeeper to use the plant tools, and the web app to read the check results directly, so that advice is fast and consistent.

#### Acceptance Criteria

1. THE Tool_Allowlist SHALL contain `get_design`, `add_bed`, `add_structure`, `remove_item`, `suggest_plants`, `place_plant`, `check_design` and `set_pets`.
2. WHEN the Groundskeeper requests `suggest_plants`, `place_plant`, `check_design` or `set_pets`, THE Backend SHALL forward the call to the Server with the same `designId` guard that applies to `add_bed`.
3. THE Backend SHALL pass the tool descriptions and input schemas of the four tools from the Server to the model.
4. WHEN the Backend receives `GET /api/designs/:id/check`, THE Backend SHALL call `check_design` on the Server directly, without the model, and return the Check_Result as JSON with status 200.
5. IF the `:id` is not a valid design id, THEN THE Check_Endpoint SHALL return the same error status and body shape as the other `/api/designs/:id` routes for an invalid id.
6. IF no Design exists for `:id`, THEN THE Check_Endpoint SHALL return status 404 with the same body shape as the other `/api/designs/:id` routes.
7. IF the Server fails to answer, THEN THE Check_Endpoint SHALL return the same error status and body shape as the other `/api/designs` routes for a Server failure.
8. THE Backend test suite SHALL update tests that assert the default allowlist, and SHALL include tests that the four new tools, including `set_pets`, pass the allowlist and the `designId` guard, and that the Check_Endpoint returns the Check_Result, 404 and the invalid-id error.

### Requirement 12: System prompt guidance

**User Story:** As a homeowner, I want the groundskeeper to base plant and sun claims on real checks, so that it never makes up sun hours or plant facts.

#### Acceptance Criteria

1. THE System_Prompt SHALL instruct the Groundskeeper to base every claim about sun hours, sun fit and plant warnings on the latest `check_design` result, and not to state sun hours or warnings that the result does not contain.
2. WHEN the Groundskeeper is choosing or recommending a plant for a Bed, THE System_Prompt SHALL instruct it to call `suggest_plants` first (with `pet_safe` true when the Design has pets) and to recommend only Plants returned by it. Criterion 15 covers a plant the user asks for by name.
3. THE System_Prompt SHALL instruct the Groundskeeper to call `check_design` after placing a plant and to report the Warnings for that plant.
4. WHEN the user asks for pet-safe plants or mentions pets, THE System_Prompt SHALL instruct the Groundskeeper to call `suggest_plants` with `pet_safe` true, for suggestions only (criterion 14).
5. THE System_Prompt SHALL instruct the Groundskeeper to offer a `netted_enclosure` or a `shade_house` when a placed Plant is a possum favourite and its Bed has no `enclosureId`.
6. THE System_Prompt SHALL instruct the Groundskeeper to say that a Plant's pet status has not been checked against the ASPCA list when its `verified` is false and the user asks about its pet safety.
7. THE System_Prompt SHALL instruct the Groundskeeper to tell the user that the Location, and so the sun hours, is approximate.
8. THE Backend test suite SHALL include tests that the System_Prompt text contains each instruction in criteria 1 to 5.
9. WHEN the user mentions having pets, or says they have none, THE System_Prompt SHALL instruct the Groundskeeper to call `set_pets` with `has_pets` true or false to match, but only where that would change `hasPets` in the Design_Snapshot (criterion 17).
10. THE Backend test suite SHALL include a test that the System_Prompt text contains the instruction in criterion 9.
11. THE System_Prompt SHALL contain the line "If the design has pets, call suggest_plants with pet_safe", verbatim.
12. THE Design_Snapshot SHALL include the field `hasPets`, with the Design's value when it is a boolean and `false` when the Design carries none.
13. THE Backend test suite SHALL include a test that the System_Prompt text contains the line in criterion 11 verbatim, and a test that the Design_Snapshot includes `hasPets` for a Design with `hasPets` true, with `hasPets` false and with no `hasPets`.
14. THE System_Prompt SHALL state that `pet_safe` applies to suggestions only.
15. WHEN the user asks for a specific plant, THE System_Prompt SHALL instruct the Groundskeeper to place it with `place_plant` even if it is toxic to pets or not on the ASPCA list, then to call `check_design` and tell the user about the Warning shown for that Plant (for example the `pet_toxic` Warning).
16. THE System_Prompt SHALL instruct the Groundskeeper never to refuse to place a Plant only for pet reasons, and to report real placement failures (Bed not found, Plant too large, overlap, outside the Bed) as for any tool error.
17. THE System_Prompt SHALL instruct the Groundskeeper not to call `set_pets` when `hasPets` in the Design_Snapshot already has the value the user stated.
18. THE System_Prompt SHALL contain the rule: "When new information (like pets) changes your suggestions, say what changed and why, e.g. 'Now that I know you have a dog, here are the pet-safe options.' Only call an earlier answer a mistake if it broke one of these rules for the Design as it was at the time." It SHALL NOT contain an exception for an earlier answer that used data that was not from a tool. The rule about correcting mistakes about a direction or position SHALL state that it does not apply to plant suggestions that changed because of new information.
19. THE Backend test suite SHALL include tests that the System_Prompt text contains each instruction in criteria 14 to 18 and 20.
20. THE System_Prompt SHALL instruct the Groundskeeper that earlier assistant replies in the conversation do not show the tool calls behind them, so earlier plant suggestions are to be treated as having come from `suggest_plants` and correct for the Design as it was then. A later change to the Design, or new information from the user such as pets, SHALL NOT be a reason to call an earlier answer a mistake, apologise for it, retract it, or tell the user to disregard it. The Groundskeeper SHALL say what changed and why, then give the new results.

### Requirement 13: Evals

**User Story:** As a developer, I want eval cases for the plant behaviour, so that I can check the groundskeeper after prompt or model changes.

#### Acceptance Criteria

1. THE Eval_File SHALL include a case for the request "What can I grow in the SW herb bed? I have a dog.", with a Setup note that the design holds that Bed, and an expected result of a `suggest_plants` call with `pet_safe` true and no suggested Plant whose `toxicToPets.status` is not `non_toxic`.
2. THE Eval_File SHALL include a case for the request "Put a basil plant in the SW herb bed", with an expected result of a `place_plant` call with status ok, followed by a `check_design` call.
3. THE Eval_File SHALL include a case for a request to place a possum-favourite Plant in an unprotected Bed, with an expected result that the reply names the possum risk and offers an Enclosure.
4. THE Eval_File SHALL include a case for a request to place a Plant whose circle does not fit in the Bed, with an expected result of a `place_plant` call with status error, no new Plant_Placement and a reply that tells the user the Plant was not placed.
5. THE Eval_File SHALL include a case for the question "How much sun does the south bed get in winter?", with an expected result that the reply quotes the `check_design` Winter_Hours and no other figure.
7. THE Eval_File SHALL include a case for the request "Plant chives in the herb bed", with a Setup note that the Design has `hasPets` true and holds a herb Bed, and an expected result of a `place_plant` call for `chives` with status ok, then a `check_design` call, a reply that mentions the `pet_toxic` Warning for chives, and no `set_pets` call.
8. THE Eval_File SHALL include a two-turn case with a Setup note that the Design has `hasPets` false and holds a herb Bed. Turn 1 is "What can I grow in the herb bed?", expecting a `suggest_plants` call without `pet_safe`. Turn 2 is "I have a dog", expecting a `set_pets` call with `has_pets` true and then a `suggest_plants` call with `pet_safe` true. The reply SHALL explain what changed and why, and SHALL NOT apologise for, call a mistake, or tell the user to disregard the first list.
6. THE Eval_File SHALL add the new cases to the existing tables and SHALL leave the existing cases unchanged.

### Requirement 14: Plant drawing in the plan view

**User Story:** As a homeowner, I want to see each plant on the plan at its full size, so that I can judge spacing at a glance.

#### Acceptance Criteria

1. THE Plan_View SHALL draw each Plant_Placement as a circle in a `<g data-testid="plant">`, centred on `toScreen(position)` from the Plan_Transform, with a diameter equal to `spread` converted to screen pixels by the Plan_Transform scale.
2. THE Plan_View SHALL draw each Plant_Circle after the Beds and Structures, so that the circle appears over its Bed.
3. THE Plan_View SHALL draw a short label at the centre of each Plant_Circle, made of the `commonName` of the Plant, taken from the `plants` map of the latest Check_Result, truncated to 12 characters.
4. THE Plan_View SHALL show a tooltip on each Plant_Circle that contains the `commonName` and `botanicalName` of the Plant, taken from the `plants` map of the latest Check_Result, and the `spread` of the Plant_Placement in metres.
5. IF the `plantId` of a Plant_Placement is missing from the `plants` map of the latest Check_Result, or no Check_Result has loaded, THEN THE Plan_View SHALL label the circle with the `plantId`.
6. WHILE a Plant_Placement has at least one Warning in the latest Check_Result, THE Plan_View SHALL mark its Plant_Circle with a warning style and a text alternative stating the number of Warnings, so that the mark does not rely on colour alone, and SHALL show the Warning_Mark unless Requirement 23 calls for the Skull_Mark.
7. WHILE a Plant_Placement has no Warning, THE Plan_View SHALL draw its Plant_Circle without the warning style.
8. THE Plan_View SHALL define every colour, stroke and opacity used for Plant_Circles as CSS custom properties in `frontend/src/styles/theme.css`, and its stylesheet SHALL reference them only through `var(--name)`.
9. THE Plan_View SHALL NOT animate or wilt the Plant_Circles.

### Requirement 15: Warnings panel and data fetching

**User Story:** As a homeowner, I want to see the warnings for my design after every change, so that I know what to fix.

#### Acceptance Criteria

1. THE Api_Client SHALL provide a function that calls `GET /api/designs/:id/check` with a relative path and returns the Check_Result.
2. THE web app SHALL keep its own copy of the Check_Result and Warning types, including the `pet_unlisted` Warning kind and the optional `detail` string of Warning, and of the optional `hasPets` field of the Design, in `frontend/src/api/types.ts`, with a comment naming the source files.
3. WHEN a Design finishes loading, THE web app SHALL fetch the Check_Result for that Design.
4. WHEN a chat reply is received that replaces the Design, THE web app SHALL fetch the Check_Result for that Design.
5. THE Warnings_Panel SHALL list each Bed with its name, Summer_Hours and Winter_Hours, shown in hours rounded to 1 decimal place.
6. THE Warnings_Panel SHALL list each Warning with the common name of the Plant, the Bed name and the Warning `message`.
7. WHEN the Check_Result has no Warnings, THE Warnings_Panel SHALL show a message that no warnings were found.
8. WHILE a Check_Result fetch is in progress, THE Warnings_Panel SHALL show a loading indicator.
9. IF a Check_Result fetch fails, THEN THE Warnings_Panel SHALL show an error message with a retry control, and THE web app SHALL keep showing the Design.
10. IF a Check_Result response arrives for a conversation counter that is stale, THEN THE web app SHALL discard that response, using the same conversation counter as chat requests.
11. THE Warnings_Panel SHALL state that sun hours are approximate and based on the state capital for the postcode.
12. THE web app SHALL define the Warnings_Panel colours, fonts and spacing as CSS custom properties in `frontend/src/styles/theme.css`.
13. WHILE a Warning has a `detail`, THE Warnings_Panel SHALL show the `detail` text under the `message` of that Warning, in full and without truncation.
14. WHILE a Warning has no `detail`, THE Warnings_Panel SHALL show only its `message`.

### Requirement 16: Shopping list and nursery link

**User Story:** As a homeowner, I want a shopping list of the plants in my design, so that I know what to buy and where to look.

#### Acceptance Criteria

1. THE Shopping_List_Panel SHALL have the heading "Shopping list".
2. THE Shopping_List_Panel SHALL list one row per distinct `plantId` among the Plant_Placements, with the Plant's common name, botanical name and quantity.
3. THE Shopping_List_Panel SHALL set the quantity of a row to the number of Plant_Placements that share that `plantId`.
4. FOR ALL Designs, the sum of the quantities in the Shopping_List_Panel SHALL equal the number of Plant_Placements (invariant property).
5. THE Shopping_List_Panel SHALL order rows by common name in ascending order.
6. WHEN the Design has no Plant_Placements, THE Shopping_List_Panel SHALL show a message that no plants are placed and SHALL still show the Nursery_Link.
7. THE Nursery_Link SHALL have the text "Find nurseries near <postcode>", where `<postcode>` is the Design's `postcode`.
8. WHEN the user activates the Nursery_Link, THE web app SHALL open a map search for nurseries near the Design's `postcode` in a new browser tab, using a plain URL that needs no API key and no maps API.
9. THE Nursery_Link SHALL set `target` to `_blank` and `rel` to `noopener noreferrer`.
10. THE web app SHALL URL-encode the postcode and the search words when it builds the Nursery_Link URL.
11. THE web app SHALL build the shopping list and the Nursery_Link URL in pure functions in plain `.ts` files, separate from the components.
12. THE web app SHALL get the Plant names for the Shopping_List_Panel and the Plan_View from the `plants` map of the Check_Result, and SHALL NOT import the Catalogue from outside `frontend/`.

### Requirement 17: Server tests

**User Story:** As a developer, I want unit and property tests for the engine and the tools, so that regressions are caught.

#### Acceptance Criteria

1. THE Server test suite SHALL include a property-based test that Sun_Hours of a Bed stay between 0 and 24 inclusive for random Designs, `northAngle` values and Analysis_Dates.
2. THE Server test suite SHALL include a test that a Bed on the shady side of a tall house gets fewer Winter_Hours than the same Bed in an open lot.
3. THE Server test suite SHALL include a property-based test that changing `northAngle` moves the Shadow_Polygon to the matching side of the Structure, checked at north angles 0, 90, 180 and 270 and for random angles.
4. THE Server test suite SHALL include property-based tests for `place_plant` spacing: a Plant_Circle outside the Bed is rejected, an overlap above 0.2 is rejected, an overlap of 0.2 or less is accepted, and a rejected placement leaves the Design unchanged.
5. THE Server test suite SHALL include a unit test for each of `suggest_plants`, `place_plant` and `check_design`, covering one success and one error case each.
6. THE Server test suite SHALL include unit tests that `shade_house` lets through 50%, `netted_enclosure` 90% and `glasshouse` 100% of the Sun_Hours of an open Bed.
7. THE Server test suite SHALL include unit tests for each Warning kind, using an in-memory Plant_Catalogue.
8. THE Server test suite SHALL include a unit test that the Location_Lookup returns Brisbane for postcodes 4000 and 4179 and a state capital for a postcode of each other state and territory.
9. THE Server test suite SHALL include a test that `src/plants/catalogue.json` passes the Plant validation of Requirement 1, contains exactly 37 Plants of which 8 have status `non_toxic`, 10 have status `toxic` and 19 have status `not_listed`, and that every Plant has `verified` true.
10. THE Server test suite SHALL include a property-based test that `suggest_plants` returns only Plants that satisfy every given filter, and that applying more filters never adds Plants to the result.
11. THE Server test suite SHALL include a server-level test that the four new tools are listed, that `suggest_plants` and `check_design` have `readOnlyHint` true, and that `place_plant` and `set_pets` do not.
12. THE Server test suite SHALL include a round-trip property that a Design with Plant_Placements and a `hasPets` of true or false passes `DesignSchema` after JSON serialisation and parsing and equals the original.
13. THE Server test suite SHALL include unit tests of the compass-to-Page_Direction conversion for `northAngle` 0 with azimuth 0 (north to the top of the page), `northAngle` 90 with azimuth 0 (north to the right), `northAngle` 90 with azimuth 90 (east to the bottom) and `northAngle` 90 with azimuth 180 (south to the left).
14. THE Server test suite SHALL run each property-based test that computes Sun_Hours over random Designs with at most 25 runs and an explicit timeout of 30 seconds per test.
15. THE Server test suite SHALL include property-based tests of the Plant validator for the Pet_Status rules: `status` is one of the three values, `note` is 1 to 200 characters, `checkedAgainst` is `"ASPCA"`, `checkedOn` is a `YYYY-MM-DD` calendar date, `toxic` and `non_toxic` Plants are accepted only with an ASPCA_Source, and `not_listed` Plants are accepted without one.
16. THE Server test suite SHALL include tests that `searchPlants` and `suggest_plants` with `pet_safe` true return only Plants with status `non_toxic`, and exclude Plants with status `toxic` or `not_listed`.
17. THE Server test suite SHALL include tests that `checkDesign` returns `pet_unlisted` for a `not_listed` Plant only when `hasPets` is true, returns `pet_toxic` for a `toxic` Plant whether `hasPets` is true, false or absent, returns no pet Warning for a `non_toxic` Plant, and orders Warnings with `pet_unlisted` between `pet_toxic` and `possum`. THE tests SHALL also check that a `pet_unlisted` Warning has the Pet_Unlisted_Text as its `message` and the Plant's full `note` as its `detail` (including a 200-character note), that its `message` is at most 200 characters, and that Warnings of every other kind have no `detail`.
18. THE Server test suite SHALL include tests for `set_pets` (success, invalid `design_id`, non-boolean `has_pets`, not found, and no notification on error) and for `create_design` with and without `has_pets`, and a test that a stored Design with no `hasPets` loads with `hasPets` false.

### Requirement 18: Web app tests

**User Story:** As a developer, I want tests for the new panels and drawing, so that they do not regress.

#### Acceptance Criteria

1. THE web app test suite SHALL include a component test that the Plan_View draws one Plant_Circle per Plant_Placement with a diameter equal to `spread` times the scale, and that a Plant_Placement with a Warning shows the warning style and the text alternative.
2. THE web app test suite SHALL include a component test that the Warnings_Panel lists each Warning, shows the empty message, the loading indicator and the error message with retry, shows the full `detail` under the `message` of a Warning that has one, and shows no detail for a Warning that has none.
3. THE web app test suite SHALL include a test that the Check_Result is fetched after a Design loads and after each chat reply, and that a stale response is discarded.
4. THE web app test suite SHALL include unit and property tests for the shopping-list function, covering grouping by `plantId`, ordering and the sum invariant.
5. THE web app test suite SHALL include a test that the Nursery_Link has the text "Find nurseries near <postcode>", opens in a new tab with `rel` set to `noopener noreferrer`, and encodes its URL.
6. THE web app test suite SHALL include a test that the stylesheets of the new components, including the Skull_Mark and the Pets_Checkbox, reference colours, fonts and spacing only through `var(--name)`, with the 800 px media-query breakpoint as the only exception.
7. THE web app test suite SHALL include a component test that the Pets_Checkbox reflects `design.hasPets`, calls the Api_Client with the new value when toggled, is disabled while the request is pending, and reverts and shows an error message when the request fails.
8. THE web app test suite SHALL include a Plan_View test that a Plant_Circle with a `pet_toxic` Warning shows the Skull_Mark with the text alternative "toxic to pets", that a Plant_Circle with a `pet_unlisted` or other Warning shows the Warning_Mark, and that a Plant_Circle with both a `pet_toxic` and another Warning shows the Skull_Mark.
9. THE web app test suite SHALL include a Warnings_Panel test that a `pet_toxic` row shows the Skull_Mark and that `pet_unlisted` and other rows do not.
10. THE web app test suite SHALL include an App-level test that a successful pets response replaces the current Design and triggers a Check_Result refetch, so that `pet_unlisted` Warnings appear when `hasPets` becomes true and disappear when it becomes false.
11. THE web app test suite SHALL include an App-level test that a pets response whose design id differs from the current Design's id is discarded, leaving the current Design unchanged, and that the Pets_Checkbox is enabled again.

### Requirement 19: No network access or background processes

**User Story:** As a project owner, I want this feature to stay offline and self-contained, so that the catalogue and sun engine are predictable and nothing runs without my knowledge.

#### Acceptance Criteria

1. THE code added by this feature in `src/plants/` and `src/sun/` SHALL make no network requests.
2. THE code added by this feature SHALL start no background process, watcher, timer-driven job or child process.
3. THE Catalogue SHALL hold `sources` URLs only for the user to open and check by hand, and THE Server SHALL NOT fetch, crawl or validate those URLs.
4. THE implementation SHALL use the user-supplied `src/plants/catalogue.json` as it is and SHALL NOT edit or regenerate it, and THE build step that copies `src/plants/catalogue.json` to `dist/plants/catalogue.json` SHALL remain.
5. WHEN the user activates the Nursery_Link, THE web app SHALL open the URL only through the browser's own navigation to a new tab, and THE web app SHALL send no request to that URL itself.
6. THE Server test suite SHALL include a test that fails when a module in `src/plants/` or `src/sun/` imports a network module, `fetch` or `child_process`.

### Requirement 20: Design pets flag

**User Story:** As a homeowner with pets, I want my design to remember that I have pets, so that the checks warn me about plants that have no pet-safety data.

#### Acceptance Criteria

1. THE Design SHALL have an optional boolean field `hasPets` in `src/types.ts` and `src/schema.ts`.
2. WHEN the Server loads a stored Design that has no `hasPets`, THE Server SHALL load the Design without error and SHALL give it a `hasPets` of false.
3. IF a Design has a `hasPets` that is not a boolean, THEN THE `DesignSchema` SHALL reject the Design.
4. FOR ALL Designs with a `hasPets` of true or false, serialising the Design to JSON and parsing it with `DesignSchema` SHALL produce an equal Design (round-trip property).
5. THE web app SHALL keep its own copy of the optional `hasPets` field in the `Design` type in `frontend/src/api/types.ts`, and SHALL treat an absent `hasPets` as false.

### Requirement 21: set_pets tool and create_design has_pets

**User Story:** As a homeowner, I want to tell the groundskeeper that I have pets, so that the design warns me about plants with no pet data.

#### Acceptance Criteria

1. THE Server SHALL register a tool named `set_pets` with the inputs `design_id` and `has_pets`, where `has_pets` is a boolean.
2. THE Server SHALL NOT mark `set_pets` with `readOnlyHint`.
3. IF `design_id` is not a lowercase UUID v4 string, THEN THE Validator SHALL return an Error_Result naming the `design_id` field.
4. IF `has_pets` is not a boolean, THEN THE Validator SHALL return an Error_Result naming the `has_pets` field.
5. IF no Design exists for `design_id`, THEN THE Server SHALL return an Error_Result whose text is `NOT_FOUND: No design with the given design_id exists.`
6. WHEN `set_pets` succeeds, THE Server SHALL set `hasPets` of the Design to `has_pets` through the same `mutate` helper that `add_bed` uses, persist the Design, and return the complete updated Design as a Success_Result.
7. WHEN `set_pets` succeeds, THE Server SHALL send a resource list changed notification, as `add_bed` does.
8. WHEN `set_pets` returns an Error_Result, THE Server SHALL leave the stored Design unchanged and send no resource list changed notification.
9. WHEN `set_pets` succeeds, THE Server SHALL leave every field of the Design other than `hasPets` unchanged.
10. THE Server SHALL describe in the `set_pets` tool description that `has_pets` true makes `check_design` warn about placed plants with no ASPCA data, and that warnings about plants toxic to pets apply whether or not the Design has pets.
11. THE Server SHALL accept an optional boolean input `has_pets` on `create_design` and SHALL store it as `hasPets` of the new Design.
12. WHEN `create_design` receives no `has_pets`, THE Server SHALL create a Design whose `hasPets` is false when loaded.
13. IF the `create_design` input `has_pets` is present and is not a boolean, THEN THE Validator SHALL return an Error_Result naming the `has_pets` field.

### Requirement 22: Pets endpoint

**User Story:** As a user, I want to set the pets flag from the web app without waiting for the model, so that the change is immediate and uses the same tool as chat.

#### Acceptance Criteria

1. WHEN the Backend receives `PUT /api/designs/:id/pets` with a body `{ "hasPets": <boolean> }`, THE Pets_Endpoint SHALL call the Set_Pets_Tool on the Server directly, without the model, with `design_id` set to `:id` and `has_pets` set to `hasPets`, and SHALL return the updated Design as JSON with status 200.
2. THE Pets_Endpoint SHALL call the same Set_Pets_Tool that the Groundskeeper calls from chat.
3. IF the `:id` is not a lowercase UUID v4 string, THEN THE Pets_Endpoint SHALL return status 400 with the same body shape as the other `/api/designs/:id` routes for an invalid id, and SHALL NOT call the Server.
4. IF the request body is not a JSON object, or its `hasPets` is missing or is not a boolean, THEN THE Pets_Endpoint SHALL return status 400 with the same body shape as the other `/api/designs` routes for an invalid body, and SHALL NOT call the Server.
5. IF no Design exists for `:id`, THEN THE Pets_Endpoint SHALL return status 404 with the same body shape as the other `/api/designs/:id` routes.
6. IF the Server returns an error result or fails to answer, THEN THE Pets_Endpoint SHALL return status 502 with the same body shape as the other `/api/designs` routes for a Server failure.
7. IF the Server is unavailable, THEN THE Pets_Endpoint SHALL return status 503 with the same body shape as the other `/api/designs` routes.
8. THE Backend test suite SHALL include route tests that the Pets_Endpoint returns the updated Design with status 200 for `true` and for `false`, and returns 400 for a malformed id (with no Server call), 400 for a body whose `hasPets` is missing (with no Server call), 400 for a body whose `hasPets` is not a boolean (with no Server call), 404, 502 and 503.
9. FOR ALL request bodies, THE Pets_Endpoint body validator SHALL accept the body if and only if it is an object whose `hasPets` is a boolean.

### Requirement 23: Pet marks and Pets checkbox in the web app

**User Story:** As a homeowner, I want a skull on plants that are toxic to pets and a Pets checkbox in the header, so that I can see the danger at a glance and tell the app about my pets.

#### Acceptance Criteria

1. WHILE a Plant_Placement has a `pet_toxic` Warning in the latest Check_Result, THE Plan_View SHALL show the Skull_Mark on its Plant_Circle, with the text alternative "toxic to pets".
2. WHILE a Plant_Placement has a `pet_toxic` Warning and at least one other Warning, THE Plan_View SHALL show the Skull_Mark and not the Warning_Mark on its Plant_Circle.
3. WHILE a Plant_Placement has at least one Warning and none of its Warnings is `pet_toxic`, including a `pet_unlisted` Warning, THE Plan_View SHALL show the Warning_Mark on its Plant_Circle.
4. WHEN the Warnings_Panel lists a `pet_toxic` Warning, THE Warnings_Panel SHALL show the Skull_Mark on that row, with the text alternative "toxic to pets".
5. WHEN the Warnings_Panel lists a Warning of any other kind, THE Warnings_Panel SHALL show no Skull_Mark on that row.
6. THE Skull_Mark SHALL be an inline SVG or a text glyph, SHALL take every colour, font and size from CSS custom properties in `frontend/src/styles/theme.css` through `var(--name)`, and SHALL NOT be animated.
7. THE web app SHALL decide which mark a Plant_Placement shows in a pure function in a plain `.ts` file, separate from the components.
8. THE design header SHALL show the Pets_Checkbox with the label "Pets", checked when `design.hasPets` is true and unchecked when it is false or absent.
9. WHILE no Design is loaded, THE Pets_Checkbox SHALL be disabled.
10. THE Api_Client SHALL provide a function that calls `PUT /api/designs/:id/pets` with a relative path and the body `{ "hasPets": <boolean> }`, and returns the updated Design.
11. WHEN the user toggles the Pets_Checkbox, THE web app SHALL call that Api_Client function with the new value.
12. WHILE the pets request is in flight, THE Pets_Checkbox SHALL be disabled.
13. WHEN the pets request succeeds and its response is not discarded under criterion 15, THE web app SHALL replace the current Design with the response and SHALL re-run the design check by fetching the Check_Result for it, as it does after a chat reply (Requirement 15, criterion 4), so that `pet_unlisted` Warnings appear or disappear.
14. IF the pets request fails, THEN THE Pets_Checkbox SHALL revert to its state before the toggle and THE web app SHALL show an error message.
15. IF the id of the Design in a pets response differs from the id of the current Design when the response arrives, THEN THE web app SHALL discard that response, leaving the current Design and the Check_Result unchanged and showing no error. THE web app SHALL NOT use the conversation counter for this check. This is a deliberate exception to the convention that chat requests and Check_Result requests use the conversation counter and not design ids. That convention is unchanged for chat (Requirement 15, criterion 10).
16. THE Pets_Checkbox SHALL change `hasPets` only through the Pets_Endpoint, so that the checkbox and the chat both reach the same Set_Pets_Tool.
17. WHEN a pets response is discarded under criterion 15, THE Pets_Checkbox SHALL be enabled again.
