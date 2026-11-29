# Bugfix Requirements Document

## Introduction

At 100% browser zoom the web app's panels overlap each other. The plan Legend overflows the plan panel and covers the Shopping list. The Shopping list panel overlaps the chat panel and hides the chat input and Send button. The Warnings panel heading is cut off. Users cannot send chat messages and cannot read the warnings or the shopping list. The page layout uses a fixed `100vh` height and a fixed-height plants row, so content that does not fit overflows its grid track instead of making the page scroll.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the plan shows a Legend with many entries at 100% zoom THEN the system draws the Legend outside the plan panel so that it covers the Shopping list

1.2 WHEN the viewport is short enough that the plan and chat minimum heights (20rem) exceed their grid row THEN the system lets the Shopping list panel overlap the chat panel and hide the chat input and Send button

1.3 WHEN the Warnings panel content is taller than the fixed plants row (40vh) THEN the system clips the Warnings panel so its heading is cut off

1.4 WHEN the browser zoom is 75% or 125% THEN the system shows the same overlap or clipping, because the page height is fixed at `100vh` and the plants row height is fixed

1.5 WHEN the Legend is shown THEN the system gives the user no way to collapse it and it has no "Legend" heading

### Expected Behavior (Correct)

2.1 WHEN the plan shows a Legend with many entries THEN the system SHALL keep the Legend inside the plan panel, anchored at its bottom right, with a maximum height and its own scroll, and the plan panel SHALL contain its overlays (`position: relative; overflow: hidden`)

2.2 WHEN the viewport is 800 px wide or more THEN the system SHALL show the plan (about two-thirds of the width) and the chat (about one-third) side by side with the same height (`max(60vh, 480px)` from a theme variable), the chat messages SHALL scroll inside the chat panel, and the chat input and Send button SHALL stay pinned at the bottom of the chat panel and be visible

2.3 WHEN the Warnings and Shopping list panels are shown THEN the system SHALL place them side by side in a second row at their natural height, with nothing clipped, and the page SHALL scroll when the content is taller than the window; the fixed `100vh` page height and the `--plants-panel-height` row SHALL be removed

2.4 WHEN the browser zoom is 75%, 100% or 125% THEN the system SHALL show no panel overlapping another

2.5 WHEN the Legend is shown THEN the system SHALL render it as a native `<details>` element, open by default, with a `<summary>` reading "Legend", keeping all existing legend items and their `data-testid` values

2.6 WHEN the viewport is under 800 px wide THEN the system SHALL stack header, plan, chat, warnings and shopping list in one column, with plan and chat heights that keep the chat input visible

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the plan has structures, protected beds, effects or the winter shadow THEN the system SHALL CONTINUE TO show the same legend items with the same `data-testid` values (`legend-effect-<effect>`, `legend-winter-shadow`) and swatches

3.2 WHEN the plan has no structures and no protected beds THEN the system SHALL CONTINUE TO omit the Legend

3.3 WHEN the user zooms, pans or uses the plan overlays (compass, scale bar, fog, skulls, season toggle) THEN the system SHALL CONTINUE TO behave as before

3.4 WHEN the user selects a plant or bed, or presses the Clear plants button THEN the system SHALL CONTINUE TO behave as before

3.5 WHEN the user sends chat messages and receives replies THEN the system SHALL CONTINUE TO show them in the chat panel with the same behaviour as before

3.6 WHEN the frontend test suite runs THEN the system SHALL CONTINUE TO pass all 427 existing tests

3.7 WHEN styles are written THEN the system SHALL CONTINUE TO define all colours, fonts and spacing as CSS variables only in `frontend/src/styles/theme.css`, with the 800 px media-query breakpoint as the only literal exception
