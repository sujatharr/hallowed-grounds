# Prompt: final-touches (send in a NEW Kiro spec chat AFTER cosmetic-polish is committed)

Create a spec called final-touches. Tasks 1-7 are all required.

Found in the 2 Dec D3 re-run: "Add a gardenia right outside the bedroom's south
window" placed the gardenia straight away (13.2 h summer, 2.0 h winter) and only
then warned that it will scorch and sulk. A designer should warn first.

1. Designer rule (append after the last rule; with cosmetic-polish that is rule 81)
   - "When the user names a plant that has fits: false for the bed it would go
     in, don't place it yet. Say in one or two lines why it won't thrive there,
     in sun hours, offer up to two plants with fits: true that keep what the
     user wanted (for example scent or colour), and place the named plant only
     if the user confirms."
   - Rules 1 to 80 unchanged, word for word; exact rule-count tests go from 80
     to 81 (82 after task 7) (spec-mandated, listed in KIRO_NOTES.md).

2. No code change to apply_layout: userRequested still lets a confirmed plant
   through. This is a prompt-only change.

3. Tests: rule 81 text exact; rule count exactly 82 once task 7 adds rule 82;
   earlier rules unchanged. Add an evals.md case: "Add a gardenia right outside the bedroom's
   south window" on the D3 draft -> explains, offers alternatives, places
   nothing; then "yes, plant the gardenia" -> placed with a warning.

4. 3D labels show through walls (for example "Side (south)" drawn on the house
   wall). Hide a label when its anchor point is behind a building from the
   current camera, or draw labels with depth testing, keeping contrast >= 4.5:1
   and theme tokens only. Test: a label whose anchor is behind the house from
   the Hero view is hidden.

5. Night 3D is too dark: house and garage walls are almost black and blend
   into the background. Raise the Night wall, roof and ground brightness so
   buildings stand out clearly from the background, keeping the haunted
   palette (dark, cool, eerie) and plants readable. Theme tokens only; Day
   mode unchanged. Test: in Night, the wall colour's contrast against the
   background colour is at least 3:1, and every Day token is unchanged.

6. Day 3D roof contrast: roofs are a pale beige close to the wall colour, so
   buildings read flat from high angles. Make Day roofs a clearly different,
   slightly darker tone than walls (for example a soft terracotta or grey),
   theme tokens only. Test: in Day, roof vs wall contrast is at least 1.5:1;
   Night tokens other than task 5's are unchanged.

7. Under-planted beds (non-blocking): the designer planted 3 rosemary in a
   3 m x 1.5 m bed. apply_layout's result adds a notes list (not a failure):
   for each bed whose plant count is below 60% of the recommendedCount
   suggest_plants would give for that plant and bed, one line naming the
   bed, the count and the recommended count. Add a designer rule (after rule
   81): "If apply_layout notes a bed as under-planted, top it up to the
   recommended count unless the user asked for fewer." Rule count goes to
   82. Tests: a sparse bed gets a note, a full bed gets none, a layout with
   notes is still applied, and existing apply_layout outputs are unchanged
   apart from the added notes field.

Constraints: same run rules as the other specs (one task at a time, never
parallel; one npm test/typecheck/build at a time; terminal only for those;
built-in read/search/edit only, no shell file edits; no git; no npm install;
never read .env files; continue at checkpoints if all pass; stop after 3
honest attempts and write to KIRO_NOTES.md; never weaken, skip or delete a
test; goldens never regenerated; example tests required, property tests
optional; no cross-package imports in tests).
