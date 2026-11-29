# Bugfix Requirements Document

## Introduction

The visual check of the earlier `plan-visuals` spec failed. Five defects were found in the plan view and in the Tidy bed behaviour:

- Plant symbols look like clip-art instead of landscape-plan symbols.
- Symbols are chosen by plant category, so unlike plants share a symbol, and no strappy form exists.
- Tidy bed leaves rows off-centre with uneven gaps.
- Bed labels sit at the bed centre and cover plants.
- The layout wastes space when the chat is collapsed, the grid is too prominent, and there is no way to zoom to the beds.

The reference for item 1 is a six-symbol drawing on a dark mulch background: canopy shrub (lilly pilly), flowering shrub (lavender), herb clump (rosemary, basil), strappy (lemongrass, kangaroo paw), groundcover (dichondra) and fern (Boston fern). Each symbol is drawn in layers: soft drop shadow, dark scalloped outline, mid canopy, lighter sunlit patch offset to the top-left of the page, thin branch lines from the centre, and small highlight dots.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a plant is drawn in the plan view THEN the system draws a flat, clip-art style symbol without a drop shadow, scalloped outline, sunlit patch, branch lines or highlight dots, and with greens that do not match the reference drawing.

1.2 WHEN a plant is drawn in the plan view THEN the system chooses the symbol from the plant's category, so plants of different form in one category (for example lavender and lilly pilly) get the same symbol, and no strappy symbol exists.

1.3 WHEN a catalogue entry is read, or `check_design` returns its `plants` map THEN the system provides no `form` field, so the frontend cannot choose a symbol by plant.

1.4 WHEN Tidy bed arranges a bed THEN the system leaves rows off-centre in the bed, spaces plants unevenly along a row, spaces rows unevenly across the bed's depth, and leaves row centrelines not aligned.

1.5 WHEN a bed has a label THEN the system draws the label at the bed's centre, where it covers plants.

1.6 WHEN the chat panel is collapsed THEN the system keeps the plan panel at its expanded height.

1.6a WHEN the page is shown in the wide layout, whether the chat panel is collapsed or expanded, THEN the system leaves an empty band of about 100 px between the header and the first panel row, so the plan panel and the chat panel both start well below the header.

1.7 WHEN the Warnings or Shopping panel is collapsed THEN the system keeps the panel's full height instead of shrinking it to its header.

1.8 WHEN the plan view first loads THEN the system shows the grid with prominent lines, and offers no control to zoom to the beds and structures.

1.9 WHEN `check_design` returns several warnings with the same plant, the same bed and the same kind THEN the Warnings panel shows each of them as a separate row, so identical rows repeat.

### Expected Behavior (Correct)

2.1 WHEN a plant is drawn in the plan view THEN the system SHALL draw it in layers, from back to front: soft drop shadow, dark scalloped outline, mid canopy, lighter sunlit patch offset to the top-left of the page, thin branch lines from the centre, and small highlight dots. The sunlit patch offset SHALL be the same fixed drawing convention for every plant, whatever the plant's position or the design's `northAngle`, and the frontend SHALL NOT use compass maths to place it. The system SHALL take the greens for each form from theme tokens in `theme.css`.

2.2 WHEN a plant is drawn in the plan view THEN the system SHALL choose the symbol from the plant's `form` (canopy, flowering, herb, strappy, groundcover or fern) and SHALL draw a distinct strappy symbol (a fan of leaves). WHEN the plant has no `form` THEN the system SHALL fall back to the category mapping.

2.3 WHEN a catalogue entry is read THEN the system SHALL provide a `form` field with one of canopy, flowering, herb, strappy, groundcover or fern, and `check_design` SHALL include `form` in each entry of its `plants` map alongside `category`. The mapping is:
- canopy: lilly_pilly, meyer_lemon, finger_lime, passionfruit
- flowering: lavender, frangipani, hibiscus, grevillea, bottlebrush, gardenia, azalea, camellia, plumbago
- herb: basil, rosemary, oregano, vietnamese_mint, cherry_tomato, chilli, eggplant, silverbeet
- strappy: lemongrass, chives, society_garlic, kangaroo_paw, pineapple, cast_iron_plant, clivia
- groundcover: dichondra, native_violet, pigface, scaevola, sweet_potato
- fern: boston_fern, birds_nest_fern, dwarf_banana, pawpaw

2.3a WHEN `catalogue.json` is changed for this fix THEN the system SHALL change it only by adding `form` to each entry, and SHALL leave every other field and entry unchanged.

2.3b WHEN a plant is validated THEN the plant validator SHALL accept `form` only if it is one of canopy, flowering, herb, strappy, groundcover or fern, and SHALL reject any other value.

2.3c WHEN the catalogue test runs THEN it SHALL assert that all 37 plants have a valid `form`.

2.4 WHEN Tidy bed arranges a bed and the plants fit THEN the system SHALL centre each row in the bed, give equal gaps between neighbouring plants within each row, distribute rows evenly across the bed's depth, and align the row centrelines.

2.5 WHEN a bed has a label THEN the system SHALL place the label at the bed's top-left inside corner, so it does not cover plants.

2.6 WHEN the chat panel is collapsed THEN the system SHALL make the plan panel about the window height minus the header.

2.6a WHEN the page is shown in the wide layout, whether the chat panel is collapsed or expanded, THEN the system SHALL remove the empty band, so the plan panel and the chat panel start directly below the header, separated from it only by the normal layout gap.

2.7 WHEN the Warnings or Shopping panel is collapsed THEN the system SHALL shrink the panel to its header.

2.8 WHEN the plan view first loads THEN the system SHALL show the grid off by default, and SHALL draw the grid with lighter lines when the user turns it on. The system SHALL provide a "Fit beds" control that zooms the plan to the beds and structures. WHEN the design has no beds and no structures THEN "Fit beds" SHALL fall back to Fit, which zooms to the whole lot.

2.9 WHEN the Warnings panel shows warnings with the same plant, the same bed and the same kind THEN the system SHALL show them as one row, and SHALL append "× N" to that row, where N is the number of warnings in the group, only when N is greater than 1. WHEN warnings differ in plant, bed or kind THEN the system SHALL show them as separate rows. Grouped rows SHALL appear in the order of the first occurrence of each group in the `check_design` warnings.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN Tidy bed arranges a bed THEN the system SHALL CONTINUE TO group plants with the same `plantId` together, put the tallest plants to the south, keep plants from overlapping, and keep every plant inside the bed.

3.2 WHEN Tidy bed is applied to an already tidied bed THEN the system SHALL CONTINUE TO return the same layout (idempotent).

3.3 WHEN the plants cannot fit in the bed THEN the system SHALL CONTINUE TO return `does_not_fit` and leave the Design unchanged.

3.4 WHEN a plant's `form` is absent THEN the system SHALL CONTINUE TO draw it by category as before.

3.5 WHEN `check_design` is called THEN the system SHALL CONTINUE TO return its existing fields, including `category` in each `plants` entry.

3.6 WHEN the chat panel is expanded THEN the system SHALL CONTINUE TO use the current expanded layout, apart from the removal of the empty band above the plan (2.6a).

3.7 WHEN the Warnings or Shopping panel is expanded THEN the system SHALL CONTINUE TO show its full contents and keep its collapse behaviour, including the reopen announcement and stored state.

3.8 WHEN the user pans, zooms, selects a bed, structure or plant, or turns the grid on THEN the system SHALL CONTINUE TO behave as before, including the Y-flip and the `northAngle` convention.

3.9 WHEN styles are changed THEN the system SHALL CONTINUE TO define all colours, fonts and spacing as CSS variables in `theme.css` only.

3.10 WHEN a warning has no other warning with the same plant, bed and kind THEN the system SHALL CONTINUE TO show it as its own row without "× N".

3.11 WHEN `check_design` returns warnings THEN the system SHALL CONTINUE TO return the underlying warning data unchanged, with grouping applied only when the Warnings panel displays it.

3.12 WHEN the Warnings panel shows warnings THEN the system SHALL CONTINUE TO list rows and groups in the order of first occurrence in the `check_design` warnings.

## Bug Conditions

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type PlanInteraction
  OUTPUT: boolean

  RETURN X.drawsPlantSymbol
      OR X.choosesSymbol
      OR X.readsCatalogueOrCheckDesignPlants
      OR (X.isTidyBed AND X.plantsFit)
      OR X.drawsBedLabel
      OR X.chatCollapsed
      OR X.panelCollapsed
      OR X.planFirstLoad
      OR X.planPanelShown
      OR X.warningsPanelShown
END FUNCTION
```

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result ← F'(X)
  ASSERT layeredSymbolDrawn(result) AND symbolChosenByFormWithCategoryFallback(result)
     AND formPresentInCatalogueAndCheckDesign(result)
     AND rowsCentred(result) AND gapsEqualWithinRow(result) AND rowsEvenlySpaced(result)
     AND labelAtTopLeftInside(result)
     AND planHeightFillsWindowWhenChatCollapsed(result) AND noEmptyBand(result)
     AND collapsedPanelIsHeaderOnly(result)
     AND gridOffByDefaultWithLightLines(result) AND fitBedsControlPresent(result)
     AND noEmptyBandInBothChatStates(result)
     AND identicalWarningsGroupedWithCount(result)
END FOR
```

```pascal
// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```

Here F is the code before the fix and F' is the code after it. The Tidy bed preservation properties in 3.1 to 3.3 also apply to the inputs where the plants fit: same-`plantId` grouping, tallest to the south, no overlaps, inside the bed and idempotence hold for both F and F'.
