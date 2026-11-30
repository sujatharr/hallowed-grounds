# Spec 2 prompt: designer (paste into a NEW Kiro spec chat)

Create a spec called designer.

Goal: turn Hallowed Grounds from a drawing tool into a designer. The user
gives a brief in conversation; the groundskeeper (now "the designer") talks
through styles for each part of the yard, proposes a whole layout (structures,
lawn, edged beds, plants and trees chosen from the sun and the style) as a
DRAFT copy, explains each decision in plain words, and revises it in
conversation ("make the lawn bigger"). Principle: calculate in code what
models get wrong (sun, fit, placement, safety); the model chooses and explains.

Depends on: landscape-elements (structures, trees, areas, keep flags, edging,
site warnings), plan-visuals (arrangeBed, forms), plants-and-sun (sun engine),
groundskeeper-behaviour (allowlist, designId guard, system prompt).

1. Design brief (stored on the design)
   - Optional Design.brief: { styles?: styleId[] per area or overall,
     uses?: string[] (e.g. entertaining, herbs, kids, quiet), maintenance:
     low|medium|high, fragrance?: boolean, wishes?: string (<=500 chars),
     keepNotes?: string (<=500 chars) }. hasPets stays where it is.
   - Tool set_brief (design_id, brief). Idempotent. Validated, persisted,
     returns the Design.

2. Sun map (code, not the model)
   - Tool get_sun_map (design_id, season: winter|summer, cell?: 0.5..2 m,
     default 1). Returns a grid of cells inside the lot and outside solid
     structures, each with mean direct sun hours (same engine and shade
     casters as bed sun hours: structures, closed louvres, trees with
     transmission), plus a per-Area summary { area, min, mean, max, and the
     sunniest and shadiest cell }.
   - Plan view: a "Sun map" pill in Plan_Controls overlays the grid as a soft
     colour scale (Theme_File tokens only), using the existing Summer/Winter
     toggle for the season, with a legend entry. Off by default.

3. Styles catalogue (data, not prompt text)
   - New data file (e.g. data/styles.json, validated by a schema) with 6
     styles: tropical_resort, coastal, mediterranean_herb, japanese_calm,
     cottage, modern_native. Each: id, name, oneLiner, suits (sunny / shady /
     front_yard / backyard), preferred structures (patio, deck, gazebo,
     louvred_roof), pathMaterial, edging, lawnShare (none|small|medium|large),
     bedStyle (formal_rows|mass_planting|mixed), preferredTags,
     avoidTags, palette words.
   - Tool list_styles returns them (read-only).

4. Plant data and tags
   - Add the 14 new catalogue entries from new-plants.json and
     new-plants-low-maintenance.json (attached; already ASPCA-checked, keep
     their toxicToPets blocks and sources unchanged).
   - New TAGS: fragrant, low_maintenance, strong_scent, and one style tag per
     style id (style_tropical_resort, ...). Tag existing entries where true.
     Use strong_scent, NOT "rodent_deterring": evidence that plants repel
     rodents is weak, so the designer must say "strongly scented herbs" and
     give the rodent habits advice (pick fruit promptly, clear ground, no
     thick mulch against walls, closed compost) instead of promising a
     rodent-free garden.
   - Tool suggest_plants (design_id, bed_id OR polygon, style_id?, limit?):
     ranks catalogue plants for that footprint using code-computed sun hours
     (winter and summer), the plant's sun needs, mature size vs bed size,
     pets (only when hasPets), possumFavourite, brief.maintenance and
     fragrance, and style tags. Returns each with a short machine reason
     list (e.g. sun_fit, fragrant, low_maintenance, style_match). Never
     returns a plant that would get a scorch or sulk warning there.

5. Drafts (never overwrite the user's design)
   - Tool create_draft (design_id, name): copies the design (all items,
     keep flags, brief) to a new design with draftOf = original id. Drafts
     appear in the design dropdown as "<name> (draft of <original>)".
   - apply_layout is only allowed on a draft (error code not_a_draft
     otherwise). Code guarantee, not a prompt rule.

6. apply_layout (one call, all or nothing)
   - Tool apply_layout (design_id, layout) where layout lists: structures
     (add_structure inputs), lawns, trees, beds { name, polygon OR
     {width, depth, along, position}, edging, plants: [{ plantId, count }] },
     and optional removals of non-kept items.
   - Validates everything with the existing rules; if any item fails,
     nothing is saved and the error names every failing item (capped
     length). Never removes or overlaps a Kept_Item.
   - Places plants with arrangeBed (tallest to the south, grouped). If a
     bed's plants don't fit in rows, reject naming the bed and saying how
     many of each fit (same message used by Tidy bed: replace "do not fit in
     rows. Nothing was moved." with how many fit and the suggestion to
     remove some or enlarge the bed).
   - Returns the Design and the check_design result.

7. Designer behaviour (system prompt + allowlist)
   - Allowlist: set_brief, get_sun_map, list_styles, suggest_plants,
     create_draft, apply_layout (designId guard as for add_bed).
   - Flow: (a) if no brief, ask at most 4 short questions (feel/style, how
     the yard is used, maintenance, what to keep) and offer 2-3 styles PER
     AREA with one line each on why they suit that area's sun; (b) read the
     sun map before proposing and quote hours from it; (c) create a draft,
     apply the whole layout in one apply_layout call, then fix any warnings
     with one more call; (d) explain each area in 1-2 sentences (sun,
     style, views from windows, pool safety, scent where people sit, kept
     trees); (e) offer one next tweak.
   - Rules: only catalogue plants, chosen via suggest_plants; never remove
     kept items; nothing taller than 0.9 m within 900 mm outside or 300 mm
     inside a pool fence; prefer low-maintenance plants when
     maintenance=low; scent near seating and windows; mention palm frond
     drop near pools; report counts from tool results, never estimate.
   - Voice: follow .kiro/steering/visual-style.md (Designer voice section):
     warm, plain words, short, explains why.

8. Evals and the "My yard" fixture
   - Add a fixture design "My yard" (northAngle 90, lot 20 x 32 m; bottom of
     the page = east/street, right = north, top = west, left = south):
     house x 6.9-17, y 5.3-22.9; garage x 0-6.9, y 2.3-10.6; new room (house
     type) x 6.9-11.5, y 22.9-24.3 with windows facing west (pool) and south
     (garden); pool x 7.3-16.8, y 24.4-28.8 with a pool fence; kept palms in
     the strip behind the pool (y 28.8-32); kept gardenias in the front yard
     (y 0-5.3); areas front_yard, side_south (x 0-6.5, y 10.6-32),
     backyard_west (y 28.8-32), side_north (x 17.4-20); Pets off.
   - A server test applies a hand-written concept layout to a draft of
     My yard and asserts: no scorch, sulk or climbable_zone warnings; palms
     and gardenias still present; herb beds in cells with >= 6 winter
     sun hours; nothing but plants under 0.9 m within the pool clear zone.
     This proves the parts can express a real design.
   - evals.md: "design my backyard" on My yard with this brief (organised
     edged beds, low maintenance, strongly scented herbs, fragrant flowers,
     dwarf trees, patio with a partial louvred roof, bedroom views of pool
     and garden, keep the palms, no pets). Pass = a draft that keeps the
     palms and gardenias, puts sun-lovers in the sunny west end of the
     south strip and the north strip, puts shade-tolerant fragrant plants
     beside the house, a patio with louvred roof beside the new room, no
     climbable_zone warnings, every decision explained, and the original
     design unchanged.

Constraints: backward compatible (brief, draftOf optional); check_design
changes additions only; tests first incl. preservation; property tests
numRuns 20; run tasks and test suites one at a time, never in parallel;
built-in file edits and built-in search only (terminal only for npm test,
npm run typecheck, npm run build); npm only; no git; no background processes
or web fetches without asking. Plan view: no labels beyond small corner
labels; colours only via Theme_File tokens.
