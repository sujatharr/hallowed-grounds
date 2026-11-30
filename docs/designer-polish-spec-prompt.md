# Spec 4 prompt: designer-polish (paste into a NEW Kiro spec chat)

Create a spec called designer-polish.

Goal: make the designer produce a convincing whole-yard design and make 2D/3D
look good on video. Found by testing the designer on My yard (30 Nov): it put
the patio in winter shade (mean 3.2 h) instead of beside the bedroom, used
generic Tree objects as "dwarf trees", planted beds sparsely (3 plants in
10 m2), never offered styles, found no vegetables, did not know which room is
the bedroom, and the chat shows raw markdown. In 3D the bedroom camera and
the sun look rotated 90 degrees, and the scene is dark and small in the frame.
Principle as before: calculate in code what models get wrong.

0. Bug first: 3D directions rotated 90 degrees
   - "From the bedroom" with the south window looks west (toward the pool);
     winter shadows fall east instead of south. Likely
     pageAngleToSceneDirection; Property 10 cannot catch it because it
     round-trips through its own inverse.
   - Anchored failing tests first: page angle 0 -> toward the top of the page
     (scene -z), 90 -> right (+x), 180 -> bottom (+z), 270 -> left (-x). For
     My yard (northAngle 90): the south window's view points page-left; the
     winter sun comes from page-right so shadows fall page-left. Then fix,
     and confirm heroView still puts the camera on the north side.

1. find_spot tool (code chooses where)
   - find_spot(design_id, width, depth, area?, min_winter_hours?,
     min_summer_hours?, near_id? (structure, window or area), limit?) returns
     up to `limit` (default 3) candidate rectangles {x, y, width, depth,
     rotation 0|90, meanWinterHours, meanSummerHours, distanceToNear}.
   - Candidates lie inside the lot (and the area if given), do not overlap
     solid structures, beds or kept items, stay out of the pool clear zone
     (900 mm outside / 300 mm inside a pool fence), and are ranked by: meets
     the sun minimums, then nearest to near_id, then most winter sun.
     Uses the sun map grid; deterministic.
   - Allowlist + designId guard as for the other designer tools.

2. suggest_plants: recommended counts and vegetables
   - For a footprint, each suggestion gets recommendedCount: how many fit
     at a natural fullness (use the same fit rule as arrangeBed so the
     count always fits). The designer uses it unless the user asks otherwise.
   - Diagnose why no vegetables (tomato etc.) were suggested for a sunny
     bed and fix it if it is a bug. When brief.uses includes vegetables or
     herbs, boost edible plants.

3. Designer rules (system prompt, numbered rules appended)
   - Use find_spot for every new patio, deck, gazebo, lawn and bed before
     apply_layout; quote the candidate's sun hours.
   - Seating (patio/deck/gazebo) goes beside the room the user names, with
     the most winter sun available; scented plants within 3 m of seating and
     of bedroom windows.
   - New trees come from the plant catalogue (canopy plants such as dwarf
     citrus or lemon myrtle) via suggest_plants; Tree objects are only for
     existing trees.
   - Plant each bed to recommendedCount.
   - Cover every Area: each gets at least one element, or one sentence on
     why it stays as it is.
   - When the brief has no styles, offer 2-3 styles per Area first (one line
     each, from list_styles, tied to that Area's sun) and wait.
   - "Here is a layout for your brief:" opens only a finished layout, never
     a reply that is still asking questions.

4. My yard fixture naming
   - Rename the structure "New room" to "Bedroom" and its windows to
     "Bedroom west window" and "Bedroom south window" in src/fixtures/myYard.ts,
     docs/my-yard.design.json and the fixture tests (I will copy the JSON
     into data/ again myself).

5. Chat formatting
   - Render **bold**, *italic*, bullet lists and line breaks in assistant
     messages with React elements only (no dangerouslySetInnerHTML, no raw
     HTML passed through). Tests include a message containing <script> that
     renders as plain text.

6. 3D cosmetics (Theme_File tokens only)
   - Day: lighter roof and wall colours, a lighter grass ground, brighter
     ambient/hemisphere light; Night keeps the haunted palette but objects
     stay readable.
   - Hero view and Reset view frame the lot so it fills about 80% of the
     canvas width.
   - Remove the empty band above the canvas: the canvas fills the plan
     area under the pill row; the hover label goes at the right end of the
     pill row in one line (no control floating over the drawing).

7. 2D cosmetics
   - Area labels show display names (front_yard -> "Front yard",
     side_south -> "Side (south)", backyard_west -> "Backyard (west)"),
     never cut off; the stored names don't change.
   - Pet-toxic skulls and pet_toxic warning entries are shown only
     when Pets is on. The server's check_design output stays unchanged
     (goldens untouched); this is display-only in the frontend.

8. More fixes from testing (30 Nov evening, Sonnet)
   - Sun hours in replies and tool summaries are rounded to one decimal.
   - 3D labels (was stretch Requirement 16, now core): bed, structure and
     area names float above their objects, facing the camera, hidden when
     they don't fit, contrast >= 4.5:1, theme tokens only.
   - 3D plant shapes look like mushrooms (one ball on a stalk). Make the
     forms read as plants: canopy and flowering = a cluster of 3-5 overlapping
     spheres from near the bed surface (short or no visible trunk) with
     flowering dots; herb = a low cluster of small mounds; strappy = a fan of
     thin upright blades; groundcover = a low irregular mat; fern = arching
     fronds. Trees keep a visible trunk. Shapes still come from formFor.
   - Louvre Open/Close pills also appear in the 3D pill row, calling the
     same route as 2D; the 3D roof updates from the returned Design.
   - Keep flag in the UI: the selection panel shows "Kept" for a kept item
     and a "Stop keeping" button that calls set_keep(false) (then Remove
     works). Removing a kept item from the panel explains why it can't be
     removed and offers "Stop keeping".
   - find_spot must reject candidates narrower than the requested width or
     depth (the designer squeezed the patio into the 1 m gap between the
     bedroom and the pool fence).

9. Eval
   - Add an evals.md case: My yard, full brief (organised edged beds, low
     maintenance, scented herbs, fragrant flowers, dwarf fruit trees, patio
     with partial louvred roof beside the bedroom, pool and garden views,
     keep palms, no pets). Pass = patio beside the bedroom with >= 4 h winter
     sun, catalogue fruit trees, every Area covered, beds planted to
     recommendedCount, styles offered first, original design unchanged.

Constraints: backward compatible; check_design changes additions only;
goldens never regenerated; tests first incl. preservation; property tests
numRuns 20; one task at a time, never parallel; one npm test/typecheck/build
at a time; terminal only for npm test, npm run typecheck, npm run build
(optionally -- and a file path); built-in read/search/edit only, no shell
file edits; no git; never read .env files; no npm install; continue at
checkpoints if all pass; stop after 3 honest attempts and write to
KIRO_NOTES.md; never weaken, skip or delete a test.
