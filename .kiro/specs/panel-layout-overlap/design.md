# Panel Layout Overlap Bugfix Design

## Overview

The app grid in `frontend/src/App.css` has a fixed page height (`height: 100vh`) and a fixed plants row (`--plants-panel-height: 40vh`). The plan and chat have `min-height: 20rem`. On normal and short viewports and at different zoom levels, content exceeds its track and spills into the next one. The plan Legend is absolutely positioned but the plan panel does not contain it. The fix replaces the fixed heights with a theme-driven top row height (`max(60vh, 480px)`), lets the page scroll, makes the plan panel contain its overlays, and turns the Legend into a collapsible `<details>` box.

## Glossary

- **Bug_Condition (C)**: The layout state in which a panel's content is drawn over, or clipped by, another panel
- **Property (P)**: Panels never overlap, chat input stays visible, Legend stays inside the plan panel
- **Preservation**: Legend items and test ids, plan overlays, zoom and pan, season toggle, selection panel, Clear plants button and chat behaviour
- **Top row**: the plan and chat panels (`.app-layout__plan`, `.app-layout__chat`)
- **Second row**: the `.app-layout__plants` section holding Warnings and Shopping list
- **Legend**: the box in `frontend/src/plan/PlanView.tsx` (class `plan-view__legend`) that explains plan symbols

## Bug Details

### Bug Condition

The bug appears when the content of a panel is taller than the track it sits in, or when an absolutely positioned child escapes its panel. `.app-layout` is `height: 100vh` with rows `auto minmax(0, 1fr) var(--plants-panel-height)`, so the middle row shrinks as the plants row takes 40vh. Plan and chat then hit their 20rem minimum and overflow into the plants row. `.app-layout__plants` has `overflow-y: auto` and `align-items: flex-start`, which clips the Warnings heading. `.app-layout__plan` has no `position: relative` or `overflow: hidden`, so the Legend can be drawn over neighbouring panels.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type Layout { viewportWidth, viewportHeight, zoom, legendEntries, warnings }
  OUTPUT: boolean

  RETURN input.viewportWidth >= 800
         AND ( pageHeightIsFixed(input)
               OR plantsRowHeightIsFixed(input)
               OR planPanelDoesNotContainLegend(input) )
         AND panelsOverlapOrClip(input)
END FUNCTION
```

Under 800 px the layout is already a single flex column. The Legend defect (1.1, 1.5) applies at every width.

### Examples

- 100% zoom, 900 px tall window, many Legend entries: the Legend covers the Shopping list. Expected: Legend stays inside the plan panel and scrolls.
- 100% zoom, many warnings and shopping rows: the Shopping list overlaps the chat and hides the input and Send button. Expected: chat input pinned at the bottom of the chat panel.
- 100% zoom, six warning kinds across many placements: the Warnings heading is cut off. Expected: heading visible, page scrolls.
- 125% zoom (effective viewport about 640 px tall): rows overflow their tracks. Expected: top row is at least 480 px, page scrolls.
- Legend present: no "Legend" heading, no way to collapse. Expected: `<details open>` with `<summary>Legend</summary>`.
- Edge: no structures and no protected beds. Expected: no Legend rendered, as before.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Legend items, swatches and `data-testid` values (`legend-effect-<effect>`, `legend-winter-shadow`)
- Legend omitted when there is nothing to show
- Plan zoom, pan, compass, scale bar, fog, skulls and season toggle
- Selection panel and Clear plants button
- Chat sending, replies, errors and the stale-response guard
- Header, design selector and new-design form

**Scope:**
All behaviour that is not layout geometry or the Legend wrapper element is unaffected. This includes API calls, reducers, plan transforms and component props.

## Hypothesized Root Cause

1. **Fixed page height**: `height: 100vh` on `.app-layout` at min-width 800px forces all rows into one viewport height. Content that does not fit overflows instead of growing the page.
2. **Fixed plants row**: `--plants-panel-height: 40vh` leaves only the remainder to the plan and chat, and `overflow-y: auto` on the plants section clips the Warnings heading when content is taller.
3. **Minimum heights larger than the track**: `min-height: 20rem` on plan and chat exceeds the `1fr` row on short or zoomed viewports, so they spill over the plants row.
4. **Overlay not contained**: `.app-layout__plan` lacks `position: relative` and `overflow: hidden`, so the absolutely positioned Legend (percentage `max-height` of `.plan-view`) can extend past the panel.
5. **Chat input pinned only by `height: 100%`**: `.chat-panel` relies on the grid track height. With the track no longer bounded by the viewport, the chat panel needs an explicit panel height for messages to scroll internally.

## Correctness Properties

Property 1: Bug Condition - Panels do not overlap and the Legend stays inside the plan

_For any_ layout where the bug condition holds (isBugCondition returns true), the fixed layout SHALL keep every panel in its own track, keep the chat input and Send button visible, keep the Legend inside `.app-layout__plan` as a collapsible `<details>` with a "Legend" summary, show the Warnings and Shopping list at natural height, and let the page scroll instead of clipping.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**

Property 2: Preservation - Legend content, plan behaviour and chat behaviour

_For any_ input where the bug condition does NOT hold (isBugCondition returns false), the fixed code SHALL produce the same result as the original code, preserving Legend items and test ids, plan overlays, selection, Clear plants, chat behaviour and the theme-only CSS variable rule.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct:

**File**: `frontend/src/styles/theme.css`

1. Remove `--plants-panel-height` and its comment.
2. Add `--top-row-height: max(60vh, 480px);` with a comment. Add `--top-row-min-height` style variables for the stacked layout only if needed (for example `--stacked-plan-height`, `--stacked-chat-height`), also defined here.

**File**: `frontend/src/App.css`

1. At `@media (min-width: 800px)`: `grid-template-columns: 2fr 1fr` (about two-thirds and one-third), `grid-template-rows: auto var(--top-row-height) auto`, and remove `height: 100vh`. Keep `min-height: 100vh` on the base rule so the page fills the window but can grow.
2. Plan and chat: remove the `20rem` minimums on wide layouts. Both fill the `--top-row-height` track (`min-height: 0`).
3. `.app-layout__plan`: add `position: relative; overflow: hidden`.
4. Chat: `.app-layout__chat` keeps `display: flex; flex-direction: column; min-height: 0`.
5. `.app-layout__plants`: remove `overflow-y: auto`, `min-height: 0` and `align-items: flex-start`. Use `align-items: stretch` so the panels sit side by side at natural height.
6. Under 800 px: single column. Plan and chat get explicit heights from theme variables (for example plan `max(50vh, 20rem)`, chat `max(60vh, 24rem)`) so the chat input stays visible. Plants stay stacked below.

**File**: `frontend/src/chat/ChatPanel.css`

1. Keep `.chat-panel` as a flex column with `height: 100%` and `min-height: 0`. Keep `.chat-panel__messages` with `flex: 1; min-height: 0; overflow-y: auto`. The form stays the last child with `flex: none`.

**File**: `frontend/src/plan/PlanView.tsx`

1. Change `<div className="plan-view__legend">` to `<details className="plan-view__legend" open>` with `<summary className="plan-view__legend-summary">Legend</summary>` as the first child. Keep all items and test ids unchanged.

**File**: `frontend/src/plan/PlanView.css`

1. `.plan-view__legend` stays `position: absolute; right/bottom: var(--space-2)`. Keep `max-width` and `max-height` and `overflow: auto`. Add a `.plan-view__legend-summary` rule (cursor, weight, using `var(--name)` only).

**File**: `frontend/src/plants/WarningsPanel.css` and `ShoppingListPanel.css`

1. Check for fixed heights, overflow or positioning that clip the heading, and remove any found.

## Testing Strategy

### Validation Approach

First write tests that fail on the unfixed code, then fix, then confirm they pass and the existing 427 tests still pass. jsdom has no layout engine, so layout is covered by two kinds of test: DOM structure tests and CSS-text tests (as in `frontend/src/plan/FogLayer.theme.test.tsx`). A final manual check covers real rendering.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples before the fix.

**Test Plan**: Add `frontend/src/App.layout.test.tsx`, mocking `./api/client` as `App.fetches.test.tsx` does, and `frontend/src/App.layout.css.test.ts` reading `App.css`, `theme.css` and `PlanView.css` as text. Run on UNFIXED code.

**Test Cases**:
1. **Legend summary**: Legend has a `<summary>` reading "Legend" and can be collapsed (fails on unfixed code, the Legend is a plain `div`)
2. **No fixed height**: `App.css` has no `height: 100vh` and no `--plants-panel-height` (fails)
3. **Top row variable**: `App.css` uses `var(--top-row-height)` and `theme.css` defines it (fails)
4. **Two-column split**: a `@media (min-width: 800px)` rule with a two-column split exists (fails: the current split is `60% 1fr`)
5. **Plan containment**: `.app-layout__plan` has `overflow: hidden` and `position: relative` (fails)
6. **Legend anchor**: `.plan-view__legend` is `position: absolute` with `max-height` and overflow (may pass on unfixed code, kept as a guard)

**Expected Counterexamples**:
- `App.css` still contains `height: 100vh` and `var(--plants-panel-height)`
- `.app-layout__plan` has neither `overflow: hidden` nor `position: relative`
- No `summary` element inside the Legend
- Possible causes: fixed heights, uncontained overlay, plain `div` Legend

### Fix Checking

**Goal**: For all layouts where the bug condition holds, the fixed layout meets the expected behaviour.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  result := renderFixedLayout(input)
  ASSERT expectedBehavior(result)
END FOR
```

where `expectedBehavior` means: chat input and Send button present and visible; Legend inside `.app-layout__plan` with a "Legend" summary and collapsible; plan and chat panels are siblings and neither contains the other; Warnings and Shopping list are inside neither; CSS has no fixed page height and the top row uses the theme variable.

### Preservation Checking

**Goal**: For all inputs where the bug condition does NOT hold, behaviour is unchanged.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT originalBehavior(input) = fixedBehavior(input)
END FOR
```

**Testing Approach**: The existing 427 frontend tests are the baseline. Add a property test over generated legend contents (structure types, protected flag, effects, winter shadow) that checks the item labels and test ids are the same as before, and that the Legend is absent when there is nothing to show.

**Test Plan**: Run the full frontend suite on UNFIXED code first and record that it passes, then write the Legend property test and run it on UNFIXED code.

**Test Cases**:
1. **Legend items**: labels and test ids per generated plan content
2. **Legend omitted**: no Legend when no structures and no protected beds
3. **Plan overlays and zoom**: existing zoom, pan, season toggle tests
4. **Chat and selection**: existing chat, selection panel and Clear plants tests
5. **Theme rule**: no literal colours, fonts or spacing outside `theme.css` in the CSS files touched

### Unit Tests

- CSS-text tests on `App.css`, `theme.css`, `PlanView.css`
- Legend `<details>` structure in `PlanView`

### Property-Based Tests

- Generated legend contents keep item labels and test ids
- Generated warnings (all six kinds across many placements) keep the DOM structure rules

### Integration Tests

- Render `App` with many warnings and many legend entries and check the DOM rules above
- Manual check at 75%, 100% and 125% browser zoom, and under 800 px wide
