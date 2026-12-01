# Design Document

## Overview

This spec makes four small, additive changes to the existing app. None of them
add a new page, a new data model concept, or a new way of talking to Claude.
Each change plugs into a seam that already exists:

1. **Designer replies** (Requirement 1) — four more numbered rules appended to
   the end of `buildSystemPrompt` in `backend/src/claude/systemPrompt.ts`. The
   Designer already reads numbered rules from this string; nothing about how
   the prompt is assembled or sent changes.
2. **Labels on small beds and structures** (Requirement 2) — `labelFitter.ts`
   currently has three outcomes for a label: `full`, `shortened` (with an
   ellipsis), `hidden`. This spec removes `shortened` for beds and structures,
   replacing it with a new `outside` placement that `PlanView.tsx` draws just
   outside the shape, reusing the existing overlap-resolution step
   (`resolveLabelOverlaps`) so outside labels compete for space the same way
   inside labels already do.
3. **One access-code message** (Requirement 3) — `conversation.ts` already has
   an `access_required` action that appends one `Access_Code_Message`. This
   spec makes that action idempotent (skip if the message is already the last
   assistant message) and adds a new `access_code_saved` action that removes
   it, dispatched by `ChatPanel` when `AccessCodeField` reports a successful
   save.
4. **Save status and draft names** (Requirement 4) — `App.tsx` already tracks
   every edit request (`runEdit`, `handleSetPets`, `handleSetLouvres`) and every
   chat request (`useChat`). This spec adds one small reducer, `saveStatus.ts`,
   that these call sites report to, plus one new backend route
   (`GET /api/demo-info`) and one new frontend fetch for the Draft_Notice.
   `draftLabel.ts` gets one added guard for Requirement 4's criteria 19–21.

No new runtime dependencies are needed for the frontend (`fast-check` and
`vitest` are already installed; see `frontend/package.json`). No new backend
dependencies are needed either — the new route is a plain Hono handler next to
the existing ones in `backend/src/app.ts`.

## Architecture

```mermaid
flowchart TB
    subgraph Backend
        SP["systemPrompt.ts<br/>+ rules 77-80"]
        DEMO["GET /api/demo-info<br/>(new route)"]
        CFG["protectionConfig<br/>(unchanged)"]
        CFG --> DEMO
    end
    subgraph Frontend
        CP["ChatPanel / useChat<br/>(reads toolCalls, design)"]
        CONV["conversation.ts<br/>+ access_code_saved action"]
        ACF["AccessCodeField<br/>(calls onSaved)"]
        PV["PlanView.tsx<br/>+ Outside_Label placement"]
        LF["labelFitter.ts<br/>'outside' fit replaces 'shortened'"]
        SS["saveStatus.ts<br/>(new pure reducer)"]
        HDR["Header.tsx<br/>+ Save_Status, Draft_Notice"]
        DL["draftLabel.ts<br/>+ 'draft' name guard"]
        DI["demoInfo.ts<br/>(new fetch + cache)"]
    end
    CP --> CONV
    ACF --> CONV
    PV --> LF
    DI --> DEMO
    HDR --> SS
    HDR --> DI
    HDR --> DL
```

Every arrow above is additive: existing data flow (chat request/response,
design fetch, edit requests) is unchanged. The new pieces observe or wrap that
flow; they do not replace any part of it.

## Components and Interfaces

### 1. Designer replies — `backend/src/claude/systemPrompt.ts`

The rule list already ends with:

```
'75. Use only plants with fits: true unless the user named the plant. ...'
'76. When the user asks for bright or colourful flowers, prefer plants tagged bright_flowers ...'
```

(`backend/src/claude/systemPrompt.ts` lines 242–243). This spec appends four
more literal strings to that same array, after rule 76 and before the closing
`.join('\n')`:

```
'77. Describe places by name and landmark (for example "beside the bedroom", "along the north fence", "front corner by the garage"). Give x and y coordinates only when the user asks for them.'
'78. Mention a warning that has not changed since your last reply only once. Mention it again only when it changes or the user asks about it.'
'79. When check_design returns no structural warnings and only plant warnings remain, say "no new problems" rather than "no site warnings".'
'80. Keep a reply that presents a finished layout short: one line per area or element, then one question.'
```

These are plain strings appended to the existing array literal — the function
signature, its `PromptDesign` input and the rest of its branching (`petsRule`,
`siteRule`) are untouched. Requirement 1.9 ("the output of `check_design` SHALL
stay unchanged") is satisfied because `check_design` is a separate MCP tool;
this change touches only the prompt text the Designer reads, not any tool.

Nothing in the agent loop (`backend/src/agent/loop.ts`) reads rule text or
counts rules, so the loop's behaviour is unaffected; only the tests enumerated
in Requirement 5.3 assert an exact count and need their expected number raised
from 76 to 80 (a Spec_Mandated_Test_Update, listed in the Testing Strategy).

### 2. Labels on small items — `frontend/src/plan/labelFitter.ts`, `PlanView.tsx`

**Current shape** (`labelFitter.ts` today): `fitLabel` returns `'full' |
'shortened' | 'hidden'`, and a `'shortened'` result truncates the string with
an ellipsis. `resolveLabelOverlaps` then hides whichever of two overlapping
*inside* labels belongs to the smaller item.

**New shape.** `fitLabel` keeps deciding whether the full name fits *inside*
the shape (`'full'`) or not (`'outside'` — the name for what used to be
`'shortened'`). It never truncates:

```ts
export type LabelFit = 'full' | 'outside' | 'hidden';

export function fitLabel(input: LabelFitInput): { fit: LabelFit } {
  // same box-fits-the-full-string check as today, but on a miss it returns
  // { fit: 'outside' } instead of computing a truncated substring.
}
```

`fitLabel` no longer needs to return `text`, since the outside-label text is
always the full name; callers read `fullLabel` directly. This is a type
change local to `labelFitter.ts` and its one caller, `PlanView.tsx`'s
`fitAllLabels`/`renderFittedLabel` (around lines 221–280 today).

**Where an Outside_Label is placed.** `PlanView.tsx` already computes, for
every bed and structure, a screen-space bounding box (`screenBox`,
`boundingBox`) and an inside anchor (`bedLabelPosition`,
`structureLabelPosition`). The design confirms the open point from
Requirements: placement is computed in `labelFitter.ts` itself (not
`PlanView.tsx`), so the placement logic is unit-testable without a DOM, in
line with the existing split (`labelFitter.ts` has no React/DOM import today,
and the project's Pure-file convention keeps it that way).

A new pure function is added to `labelFitter.ts`:

```ts
export interface OutsideLabelInput {
  id: string;
  fullLabel: string;
  /** Screen-pixel bounding box of the shape the label belongs to. */
  shapeBoxPx: { x: number; y: number; width: number; height: number };
  charWidthPx: number;
  /** The Plan_View's visible screen area, so a placement is never off-panel. */
  panelSizePx: { width: number; height: number };
}

export interface OutsideLabelPlacement {
  id: string;
  /** Text anchor (top-left, hanging baseline), matching the other plan labels. */
  textPx: { x: number; y: number };
  /** Present when the label does not touch the shape; draws the Leader_Line. */
  leaderPx?: { fromPx: { x: number; y: number }; toPx: { x: number; y: number } };
  boxPx: { x: number; y: number; width: number; height: number }; // for overlap resolution
}

/**
 * Candidate positions, tried in order: just above the shape's top-left corner
 * (no leader needed — touches the shape), then just left of the shape's
 * top-left corner, then above the shape's horizontal centre with a leader
 * line down to the shape's top edge. The first candidate that stays inside
 * `panelSizePx` is returned, annotated with whether the shape is a reasonable
 * place for a Leader_Line (only the third candidate needs one).
 */
export function placeOutsideLabel(input: OutsideLabelInput): OutsideLabelPlacement | null;
```

`placeOutsideLabel` returning `null` means "no panel-bounded candidate
exists"; `PlanView.tsx` then falls back to `Hover_Name` only (Requirement
2.5). This mirrors the existing `resolveLabelOverlaps` pattern: candidates are
deterministic and ordered, so the function is pure and property-testable.

**Overlap resolution.** `resolveLabelOverlaps` already takes a list of
`{ id, itemAreaPx, boxPx }` and returns the set of ids to hide, keeping larger
items' labels first. This spec reuses it unchanged for Outside_Labels: every
placed `OutsideLabelPlacement.boxPx`, together with every still-visible inside
label's `boxPx`, goes into one combined list passed to
`resolveLabelOverlaps` (Requirement 2.4 — an Outside_Label must not overlap
*any* other Item_Label, inside or outside). An Outside_Label that
`resolveLabelOverlaps` decides to hide becomes Hover_Name-only (Requirement
2.5); it is never retried at a different candidate position, which keeps the
algorithm the same two-pass shape (`fitAllLabels` → `resolveLabelOverlaps`)
the codebase already uses.

**Rendering.** `renderFittedLabel` in `PlanView.tsx` gains a branch for
`'outside'`: draw a `<text>` at `textPx` using the full name (never an
ellipsis — satisfies 2.1), a `<line>` for `leaderPx` when present (satisfies
2.2's "with a Leader_Line when the label does not touch the shape"), and keep
the existing `<title>{fullName}</title>` plus `aria-label` for Hover_Name
(satisfies 2.6). The structure/bed shape itself keeps its own `<title>` for
hover (already present via `structureTooltip` and the bed `<g>` wrapper), so
nothing about hover discovery changes other than the label no longer showing
an ellipsis.

**Markup safety (2.9).** React already escapes `{fullName}` when used as
`<text>` or `<title>` children (it is never passed through
`dangerouslySetInnerHTML`), so a name containing `<script>` renders as the
literal text today for inside labels; the new Outside_Label path uses the same
JSX text-child mechanism, so this property is inherited, not re-implemented.

**Colour and contrast (2.7).** The Outside_Label's `<text>` reuses
`.plan-view__bed-name` / `.plan-view__structure-name` (`fill:
var(--color-plan-label)`, already checked for 4.5:1 against the plan
background by existing CSS tests). The Leader_Line gets one new class,
`.plan-view__leader-line`, defined with a new `--color-leader-line` token
added to `theme.css` (Night and Day) — not reusing `--color-plan-label` for
the line, since a line is not text and does not need the same contrast
guarantee, but it does need to be visible against both the lawn and the fog;
a token is added rather than hard-coding a colour so this stays provable by a
simple "no hex outside theme.css" grep-style check used by
`PlanView.landscape.css.test.ts`.

### 3. One access-code message — `frontend/src/chat/conversation.ts`, `ChatPanel.tsx`, `AccessCodeField.tsx`

**conversation.ts.** The `access_required` case currently always appends a new
assistant message with the access-code text. It is changed to a no-op append
when the current last message is already an assistant message with that exact
content:

```ts
case 'access_required': {
  const last = state.messages[state.messages.length - 1];
  const kept = last && last.role === 'user' ? state.messages.slice(0, -1) : state.messages;
  const already = kept.length > 0 && kept[kept.length - 1].role === 'assistant'
    && kept[kept.length - 1].content === action.content;
  if (already) return { ...state, messages: kept };
  return { ...state, messages: [...kept, { role: 'assistant', content: action.content }] };
}
```

This keeps Requirement 3.2 ("keep exactly one") true regardless of how many
times a blocked attempt fires `access_required` in a row, and keeps 3.7 (user
messages and prior Designer replies stay) because `kept` only ever drops the
one unsent user message, same as today.

A new action, `access_code_saved`, removes every message whose content equals
`Access_Code_Message` (there is at most one, by the invariant above, but the
reducer filters rather than assuming that to stay correct even if called
twice):

```ts
case 'access_code_saved':
  return { ...state, messages: state.messages.filter((m) => m.content !== action.content) };
```

**Wiring.** `ChatPanel` already imports `useChat`'s `state`/`dispatch`
indirectly through the hook; the hook is extended to expose a `clearAccessPrompt`
callback that dispatches `access_code_saved` with the known message text
(imported as a constant, `ACCESS_DENIED_MESSAGE`, already exported by
`backend/src/protection/accessGuard.ts` — the Frontend keeps its own literal
copy, same convention as `Access_Code_Message` in the Glossary, defined once in
`frontend/src/api/errors.ts`'s `unauthorized` message and reused from there,
not duplicated). `AccessCodeField` already calls `setAccessCode(code)` on save
(`AccessCodeField.tsx`); it is given a new optional `onSaved?: () => void`
prop that `Header.tsx` wires to `ChatPanel`'s new callback, passed down through
`Header` → `App.tsx` → `ChatPanel`, matching the existing prop-drilling style
used for `onSetPets`.

**Conversation_Reset (3.4, 3.5).** `conversationReducer`'s `reset` case already
clears all messages; a reset after this change still removes any
Access_Code_Message along with everything else, and the next blocked attempt
dispatches `access_required` against a fresh, empty `kept`, so exactly one
message is added — no new logic is needed for 3.4/3.5 beyond the idempotency
fix above, since `reset` already behaves correctly.

### 4. Save status and draft names

**`saveStatus.ts`** (new, pure, in `frontend/src/header/`, next to
`draftLabel.ts`):

```ts
export type SaveStatus = { text: '' } | { text: 'Saving…' } | { text: 'Saved' };

export type SaveStatusAction =
  | { type: 'request_started' }
  | { type: 'request_succeeded'; changedDesign: boolean }
  | { type: 'request_failed' }
  | { type: 'design_loaded' };

export function saveStatusReducer(state: SaveStatus, action: SaveStatusAction): SaveStatus {
  switch (action.type) {
    case 'request_started': return { text: 'Saving…' };
    case 'request_succeeded': return action.changedDesign ? { text: 'Saved' } : state.previous ?? state;
    case 'request_failed': return state.previous ?? state;
    case 'design_loaded': return { text: '' };
  }
}
```

(The sketch above sets up the idea; the real reducer carries the
pre-request text explicitly — see Data Models — so "return to the text it
showed before that request started" (4.5) does not depend on request
ordering.)

**Who calls it.** `App.tsx` already serialises every design-changing request
through a small number of call sites: `runEdit` (removal, arrange, clear,
keep), `handleSetPets`, `handleSetLouvres`, and `useChat`'s `send`. Each of
these already has a clear "started / succeeded / failed" shape (a `try`/`catch`
or a `.then`/`.catch`). This spec adds one `dispatchSave(action)` call at each
existing start/success/failure point; no new request, retry, or timing logic
is introduced. A `PUT`/`POST`/`DELETE` to `/api/designs/*` is a Design_Change
unconditionally (4.2's "a chat request or an edit request"); a chat request is
a Design_Change exactly when `response.design !== null` **or**
`changedDesign(response.toolCalls)` is true — this is the resolution of the
open point below.

**`Header.tsx`.** Receives `saveStatus: SaveStatus` and renders:

```tsx
{saveStatus.text !== '' && (
  <span className="header__save-status" role="status">{saveStatus.text}</span>
)}
```

right next to `DesignSelector`, matching this spec's visual-style rule
("Controls ... are small pills at the plan's top edge" governs the *plan*;
the header's existing small-text pattern, seen in `.header__loading`, is kept
for the Save_Status so dark/light contrast and spacing come for free from
`theme.css` tokens already in use, satisfying 4.7–4.8 without new CSS beyond
one rule reusing `--font-size-sm` and `--color-text-muted`, the same tokens
`.header__loading` uses).

**Demo_Info_Route — `backend/src/app.ts`, new `backend/src/routes/demoInfo.ts`.**

```ts
// backend/src/routes/demoInfo.ts
import type { Context } from 'hono';
import type { ProtectionConfig } from '../protection/config.js';

export function handleGetDemoInfo(c: Context, config: ProtectionConfig): Response {
  return c.json({ demoSeed: config.demoSeed, draftMaxAgeHours: config.draftMaxAgeHours }, 200);
}
```

Registered in `app.ts` as `app.get('/api/demo-info', (c) =>
handleGetDemoInfo(c, deps.protection?.config ?? loadProtectionConfig({})))`,
placed with the other `app.get` routes. Because `accessGuard`'s
`isProtectedRequest` already treats every `GET` as safe (`SAFE_METHODS`), this
route is reachable without the access code with no change to
`accessGuard.ts` (satisfies 4.16). `apiRateGuard` still applies to it, as to
every `/api/*` route, unchanged. A `POST`/`PUT`/`DELETE` to
`/api/demo-info` is simply unregistered, so Hono returns its ordinary 404 —
the same outcome as any other unknown `/api` method today (satisfies 4.15;
no new not-found handling is written). `handleGetDemoInfo` reads only
`demoSeed` and `draftMaxAgeHours` off the passed `ProtectionConfig`, so
`accessCode`, the Anthropic API key, and every other `ProtectionConfig` field
are structurally unreachable from the response body (satisfies 4.13–4.14,
4.17–4.18 — `get_demo_info` the MCP tool is untouched and stays off
`DEFAULT_TOOL_ALLOWLIST`).

**Frontend demo info — `frontend/src/api/demoInfo.ts`.**

```ts
export interface DemoInfo { demoSeed: boolean; draftMaxAgeHours: number }
export function getDemoInfo(): Promise<DemoInfo> {
  return request<DemoInfo>('/api/demo-info'); // same request() helper as every other GET
}
```

`Header.tsx` fetches this once on mount (same `useEffect`-on-mount shape as
`App.tsx`'s existing `getDesigns()` call) and renders the Draft_Notice only
when the fetch resolved with `demoSeed === true`; a rejected promise (network
error, non-2xx, or a malformed body caught by the existing `request<T>` JSON
parse) leaves the Draft_Notice unrendered and does not set any error state
visible to the user, satisfying 4.11 ("SHALL NOT show the Draft_Notice and
SHALL keep working"). The N in "Drafts are kept for N hours" is
`draftMaxAgeHours` formatted with `String()` (it is already a plain number
from `parsePositiveNumber`, e.g. `24` or `0.5`); no new number formatting
logic is introduced.

**`frontend/src/api/types.ts`.** Gets one new exported interface:

```ts
// Demo_Info_Route wire type. Source: backend/src/protection/config.ts (ProtectionConfig.demoSeed,
// ProtectionConfig.draftMaxAgeHours) and backend/src/routes/demoInfo.ts.
export interface DemoInfo {
  demoSeed: boolean;
  draftMaxAgeHours: number;
}
```

placed after the existing `CheckResult`/`Warning` types, following the file's
existing one-comment-per-source convention (satisfies 4.22).

**`draftLabel.ts`.** Gets one added guard, placed before the existing
`draftOf === undefined` check:

```ts
export function draftLabel(
  design: { id?: string; name: string; draftOf?: string },
  original?: { id?: string; name: string },
): string {
  if (design.draftOf === undefined || original === undefined) return design.name;
  if (/draft/i.test(design.name)) return design.name;
  return `${design.name} (draft of ${original.name})`;
}
```

This is a pure addition to an existing pure function; `DesignSelector.tsx`,
which already calls `draftLabel`, needs no change.

### Resolved open point: how the Frontend learns a chat changed or created a design

The requirements left open which chat responses count as a Design_Change.
`useChat.ts` already answers this question for a different purpose (deciding
whether to re-fetch the design after a chat turn that reports no inline
`design`): it treats a turn as design-changing exactly when
`response.design !== null`, or — when `response.design` is `null` — when
`changedDesign(response.toolCalls)` is true (`designChangeDetection.ts`,
already covered by `designChangeDetection.property.test.ts`, Property 21).

This design reuses that exact rule for Requirement 4's Design_Change, rather
than adding a second definition:

> **Design_Change (chat)** = `response.design !== null ||
> changedDesign(response.toolCalls)`

Reasons this is the right seam, not a new one:

- It is already computed on every chat response in `useChat.send`'s `.then`
  branch; the Save_Status dispatch is one more statement at that existing
  point, not a new code path.
- It already has a property test pinning its exact behaviour
  (`DESIGN_CHANGING_TOOLS`: `create_design`, `add_bed`, `add_structure`,
  `place_plant`, `remove_item`, `set_pets`), so Requirement 4.3/4.5 inherit
  that tested precision instead of introducing an independent, possibly
  inconsistent, notion of "changed".
- It matches the Glossary's definition of Design_Change ("a chat request
  whose reply changed or created a design") word for word: `response.design
  !== null` is "changed or created" when the backend returned the new design
  inline; `changedDesign(toolCalls)` is the same thing when it did not.

For the other half of Design_Change — "an edit request to `/api/designs`" —
no detection is needed: `runEdit`, `handleSetPets` and `handleSetLouvres` only
ever run when the user asked for that specific edit, and the Hono route only
returns 2xx on success, so every settled edit promise is definitionally a
Design_Change attempt; 4.4 (failed requests never show "Saved") is handled by
dispatching `request_failed` in each existing `.catch`/`catch` block.

## Data Models

### Backend

No existing stored data model changes. One new wire shape, returned only by
the new route, never persisted:

```ts
// backend/src/routes/demoInfo.ts response body
interface DemoInfoBody {
  demoSeed: boolean;
  draftMaxAgeHours: number;
}
```

### Frontend

```ts
// frontend/src/plan/labelFitter.ts
export type LabelFit = 'full' | 'outside' | 'hidden'; // was 'full' | 'shortened' | 'hidden'

export interface OutsideLabelInput {
  id: string;
  fullLabel: string;
  shapeBoxPx: { x: number; y: number; width: number; height: number };
  charWidthPx: number;
  panelSizePx: { width: number; height: number };
}

export interface OutsideLabelPlacement {
  id: string;
  textPx: { x: number; y: number };
  leaderPx?: { fromPx: { x: number; y: number }; toPx: { x: number; y: number } };
  boxPx: { x: number; y: number; width: number; height: number };
}
```

```ts
// frontend/src/chat/conversation.ts — one new action
export type ConversationAction =
  | { type: 'submit_user'; content: string }
  | { type: 'receive_reply'; content: string; toolCalls?: ToolCallRecord[] }
  | { type: 'access_required'; content: string }
  | { type: 'access_code_saved'; content: string } // new
  | { type: 'reset' };
```

```ts
// frontend/src/header/saveStatus.ts — new pure module
export interface SaveStatusState {
  /** Text shown now: '', 'Saving…' or 'Saved'. */
  text: '' | 'Saving…' | 'Saved';
  /** Text to restore if the in-flight request turns out not to be a Design_Change (4.5). */
  previousText: '' | 'Saving…' | 'Saved';
}

export type SaveStatusAction =
  | { type: 'request_started' }
  | { type: 'request_succeeded'; isDesignChange: boolean }
  | { type: 'request_failed' }
  | { type: 'design_loaded' };

export const initialSaveStatus: SaveStatusState = { text: '', previousText: '' };

export function saveStatusReducer(state: SaveStatusState, action: SaveStatusAction): SaveStatusState;
```

```ts
// frontend/src/api/types.ts — new wire type (Demo_Info_Route)
export interface DemoInfo {
  demoSeed: boolean;
  draftMaxAgeHours: number;
}
```

```ts
// frontend/src/header/draftLabel.ts — signature unchanged, behaviour extended
export function draftLabel(
  design: { id?: string; name: string; draftOf?: string },
  original?: { id?: string; name: string },
): string;
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The prework above found several properties that restate or are subsumed by a
more general one (2.3 by 2.1/2.2; 3.1/3.5 by 3.2; 3.7 by 3.3; 4.4/4.6 folded
into the general reducer property; 4.10 combined with 4.9; 4.14/4.17 by 4.13;
4.20 combined with 4.19). The list below keeps one property per unique
validation value.

### Property 1: Designer_Rules always end with the four New_Rules, in order

*For any* `PromptDesign` (any combination of `hasPets` and house presence),
the numbered rule lines extracted from `buildSystemPrompt`'s output end with
rules 77, 78, 79 and 80, in that order, immediately after rule 76, and the
total rule count is exactly 80.

**Validates: Requirements 1.1, 1.8**

### Property 2: A bed or structure label is never truncated

*For any* label text and item box size, `fitLabel` returns either `'full'`
(when the full label fits) or `'outside'` (when it does not) — it never
returns a string shorter than the full label with a trailing ellipsis, for
any input.

**Validates: Requirements 2.1, 2.3**

### Property 3: An Outside_Label placement sits outside its shape, with a Leader_Line exactly when it does not touch the shape

*For any* shape box and panel size for which `placeOutsideLabel` returns a
placement, the placement's `textPx`/label box does not overlap `shapeBoxPx`,
and `leaderPx` is present if and only if the chosen candidate's box does not
share an edge with `shapeBoxPx`.

**Validates: Requirements 2.2, 2.3**

### Property 4: No two visible labels overlap, whether inside or outside

*For any* set of placed labels — a mix of inside-shape label boxes and
Outside_Label boxes — running the combined set through
`resolveLabelOverlaps` yields a kept subset in which no two boxes overlap,
the same invariant the function already guarantees for inside labels alone.

**Validates: Requirements 2.4**

### Property 5: The full name is always reachable as the Hover_Name, regardless of fit outcome

*For any* bed or structure and any fit outcome (`'full'`, `'outside'` shown,
`'outside'` hidden by overlap resolution, or no panel-bounded placement
exists), the rendered element's `title` text and `aria-label` equal the
item's stored name exactly.

**Validates: Requirements 2.5, 2.6**

### Property 6: A name containing markup renders as literal text, never as an element

*For any* string containing HTML-like substrings (for example `<script>`,
`<img onerror=...>`, `&amp;`), rendering that string as a bed or structure
label (in any fit outcome) produces a DOM subtree with zero `script` elements
and a text node whose content equals the original string exactly.

**Validates: Requirements 2.9**

### Property 7: Exactly one Access_Code_Message survives any sequence of blocked attempts

*For any* sequence of `ConversationAction`s drawn from `submit_user`,
`access_required` and `reset`, applying them in order to the reducer never
leaves more than one message in the resulting state whose content equals the
Access_Code_Message.

**Validates: Requirements 3.2, 3.5**

### Property 8: Saving the access code removes the Access_Code_Message and nothing else

*For any* conversation state containing an arbitrary mix of user, assistant
and Access_Code_Message entries, dispatching `access_code_saved` yields a
state whose messages are exactly the input messages with every
Access_Code_Message entry removed, in the same relative order, with every
other entry's role and content unchanged.

**Validates: Requirements 3.3, 3.7**

### Property 9: The Save_Status reducer's "Saving…"/"Saved" transitions are exact and the pre-request text is always recoverable

*For any* starting `SaveStatusState` and any sequence of
`request_started → (request_succeeded | request_failed)` pairs, (a)
`request_started` always yields `text: 'Saving…'` while remembering the
state's text from immediately before that action as `previousText`; (b)
`request_succeeded` with `isDesignChange: true` yields `text: 'Saved'`; (c)
`request_succeeded` with `isDesignChange: false` or `request_failed` yields
`text` equal to the `previousText` captured at the matching `request_started`;
and (d) `design_loaded` always yields `text: ''`.

**Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6**

### Property 10: The Demo_Info_Route response contains exactly `demoSeed` and `draftMaxAgeHours`, taken from the given config

*For any* `ProtectionConfig` (including arbitrary `accessCode`,
`chatRatePerHour`, and every other field), the JSON body returned by
`handleGetDemoInfo` has exactly the two keys `demoSeed` and
`draftMaxAgeHours`, with values equal to the same-named fields of the input
config, and contains no other key.

**Validates: Requirements 4.13, 4.14, 4.17**

### Property 11: A non-GET request to the Demo_Info_Route is indistinguishable from any other unknown `/api` method

*For any* HTTP method other than GET (POST, PUT, DELETE, PATCH) sent to
`/api/demo-info`, the response status and body shape equal those returned for
the same method sent to an arbitrary unregistered `/api` path.

**Validates: Requirements 4.15**

### Property 12: The Draft_Notice's visibility and wording key exactly off `demoSeed` and `draftMaxAgeHours`

*For any* `draftMaxAgeHours` value and `demoSeed` boolean returned by the
demo-info fetch, the Draft_Notice is rendered with text "Drafts are kept for
N hours" (where N is `draftMaxAgeHours`) if and only if `demoSeed` is `true`;
for any `demoSeed` of `false`, no Draft_Notice text is rendered.

**Validates: Requirements 4.9, 4.10**

### Property 13: `draftLabel` adds the suffix exactly when the design is a draft whose name does not already say "draft"

*For any* design name (including names containing "draft", "Draft", "DRAFT",
or the substring elsewhere in a longer word) and any defined `draftOf` and
`original`, `draftLabel` returns the bare name when the name matches
`/draft/i`, and returns `${name} (draft of ${original.name})` otherwise.

**Validates: Requirements 4.19, 4.20**

## Error Handling

- **Designer replies.** No new error path: `buildSystemPrompt` is a pure
  string function with no I/O. A malformed `PromptDesign` is already handled
  (or not) by existing branches (`petsRule`, `siteRule`); this spec does not
  change that handling.
- **Label placement.** `placeOutsideLabel` returning `null` (no panel-bounded
  candidate) is not an error; `PlanView.tsx` treats it the same as a
  `resolveLabelOverlaps`-hidden label — render the Hover_Name-only `<g>` with
  no visible text, as the existing `'hidden'` branch already does. No
  exception is thrown from the labelling path for any input, including the
  empty string, zero-size boxes, or a panel smaller than any label (the
  existing `fitLabel` already guards non-finite/zero sizes by returning
  `hidden`; `placeOutsideLabel` follows the same guard style).
- **Access-code message.** The reducer never throws; `access_code_saved` is
  safe to dispatch even when no Access_Code_Message is present (a no-op
  filter). `AccessCodeField`'s `onSaved` callback is optional, so this spec's
  change is backward compatible with any caller that does not pass it (none
  exist today outside `Header.tsx`, but the type stays optional per the
  Frontend's existing prop-drilling convention).
- **Save_Status.** A request that neither started nor finished (impossible
  given the existing call sites always pair start with success or failure)
  is not modelled; the reducer only reacts to the four actions above, so an
  unknown action is a TypeScript exhaustiveness error at compile time, not a
  runtime concern.
- **Demo_Info_Route.** `handleGetDemoInfo` cannot fail: it reads two already-
  validated, already-defaulted fields off an in-memory `ProtectionConfig` and
  returns them. There is no parsing, no I/O, and no user input to reject. If
  `deps.protection` is absent (Dev_Mode, no `.env` access code configured),
  the route falls back to `loadProtectionConfig({})`'s defaults
  (`demoSeed: false`, `draftMaxAgeHours: 24`), the same defaulting behaviour
  `loadProtectionConfig` already applies everywhere else in the backend, so
  the route never needs a 500 path.
- **Demo info fetch (frontend).** `getDemoInfo()` reuses the existing
  `request<T>` helper in `client.ts`, which already converts a network
  failure, a non-2xx status, or an unparsable body into a rejected
  `ApiError`. `Header.tsx`'s `.catch` for this one fetch swallows the error
  silently (no `role="alert"` is shown for it) per Requirement 4.11 — this is
  the one deliberate exception to the app's usual pattern of surfacing
  `ApiError.message`, because a missing Draft_Notice is cosmetic, not a
  blocked action.

## Testing Strategy

**Unit and property tests together give comprehensive coverage**: unit tests
pin exact strings, exact DOM structure, and exact route wiring (the things a
generator cannot usefully randomise); property tests pin the universal
behaviours above across hundreds of generated inputs. Every property test
uses `fast-check` (already a frontend dependency; the backend test suite does
not yet depend on it, so the one backend property test, Property 10, adds
`fast-check` as a devDependency scoped to `backend/`) configured for
`numRuns: 20` per Requirement 5.21, and is tagged with a comment of the form
`// Feature: cosmetic-polish, Property N: <text>` referencing the property
above it validates.

### Unit / example tests

- `backend/src/claude/systemPrompt.test.ts` (or the nearest existing
  systemPrompt test file): exact text of rules 77–80, and that they use no
  internal tool name beyond those already named by rules 1–76 (a fixed regex
  check against the four literal strings).
- `frontend/src/plan/labelFitter.test.ts`: `fitLabel` never returns `'full'`
  with a non-matching string and never returns anything but `'full'` /
  `'outside'`; `placeOutsideLabel` returns `null` when no candidate fits a
  1×1 px panel.
- `frontend/src/plan/PlanView.labels.test.tsx`: updates the two existing
  "shortened" tests (around lines 80–97 today) to assert `data-label-fit`
  is `"outside"`, a `<line>` leader is present when expected, and the label
  text is the full, untruncated name, not `"Herb…"`.
- `frontend/src/plan/PlanView.labels.test.tsx` (new case): a bed named
  `<script>alert(1)</script>` renders no `script` element and a text node
  equal to the literal string (Requirement 5.9).
- `frontend/src/chat/conversation.test.ts`: two consecutive `access_required`
  dispatches leave exactly one message (Requirement 5.10); `access_code_saved`
  after `access_required` removes it (Requirement 5.11); `reset` then
  `access_required` leaves exactly one (Requirement 5.12).
- `frontend/src/header/saveStatus.test.ts` (new): `"Saving…"` during a
  request, `"Saved"` after a Design_Change success, text restored after a
  no-change success (Requirement 5.13, 5.14).
- `backend/test/routes.demoInfo.test.ts` (new): `GET /api/demo-info` returns
  exactly `{ demoSeed, draftMaxAgeHours }` for a representative config
  (Requirement 5.15); `POST /api/demo-info` returns the same shape as a
  `POST` to a made-up unknown path (Requirement 5.16); the response for a
  config with a set `accessCode` never contains that string anywhere in the
  serialised body (Requirement 5.17, as a concrete check alongside Property
  10).
- `frontend/src/header/DesignSelector.draft.test.tsx` (existing file, new
  cases): `"My yard - low maintenance draft"` has no appended suffix;
  `"Patio idea"` keeps its suffix (Requirement 5.19, 5.20).
- `frontend/src/header/Header.test.tsx` (new or existing): Draft_Notice shown
  with the fetched N when `demoSeed` is `true`; absent when `false`
  (Requirement 5.18, alongside Property 12).

### Property tests

- Property 1 — `backend/src/claude/systemPrompt.property.test.ts` (new):
  `fc.record` over `hasPets: fc.boolean()` and a structures array that is
  either empty or contains a house-typed structure.
- Property 2 — extends the existing `fitLabel` arbitrary in
  `frontend/src/plan/fitLabel.property.test.ts`.
- Property 3 — `frontend/src/plan/labelFitter.property.test.ts` (new): random
  `shapeBoxPx` and `panelSizePx` (bounded to realistic plan sizes).
- Property 4 — extends `frontend/src/plan/resolveLabelOverlaps.property.test.ts`
  with a generator that mixes an `'inside'`-origin and `'outside'`-origin tag
  on each box (the tag is not read by the function; it only widens the input
  space the existing arbitrary already covers).
- Property 5 — `frontend/src/plan/PlanView.labels.property.test.tsx` (new):
  random bed/structure names and box sizes, asserting `title`/`aria-label`
  equality across all fit outcomes.
- Property 6 — `frontend/src/plan/PlanView.labels.property.test.tsx`: a
  generator of strings containing random HTML-like fragments.
- Property 7 — `frontend/src/chat/conversation.property.test.ts` (new):
  `fc.array` of the three action kinds.
- Property 8 — same file: `fc.array` of arbitrary messages plus 0 or 1
  Access_Code_Message entries at random positions.
- Property 9 — `frontend/src/header/saveStatus.property.test.ts` (new):
  `fc.array` of start/succeed-or-fail action pairs.
- Property 10 — `backend/test/routes.demoInfo.property.test.ts` (new): a
  `ProtectionConfig` arbitrary covering every field, run with `fast-check`
  at `numRuns: 20`.
- Property 11 — `backend/test/routes.demoInfo.property.test.ts`:
  `fc.constantFrom('POST', 'PUT', 'DELETE', 'PATCH')`.
- Property 12 — `frontend/src/header/Header.property.test.tsx` (new):
  `fc.boolean()` for `demoSeed`, `fc.double` (positive, finite) for
  `draftMaxAgeHours`.
- Property 13 — extends `frontend/src/header/draftLabel.test.ts` with a
  `fast-check` case generating names with and without `/draft/i` matches in
  varied casing and position.

Per Requirement 6.10, no existing test is weakened, skipped or deleted; the
three files named in Requirement 5.3
(`systemPrompt.designerFit.exploration.test.ts`,
`systemPrompt.efficiency.test.ts`, `systemPrompt.designerPolish.test.ts`) get
their exact-count assertions raised from 76 to 80 and their "ends with rule
76" check raised to rule 80, each logged in `KIRO_NOTES.md` as a
Spec_Mandated_Test_Update per Requirement 5.6. The two
`PlanView.labels.test.tsx` cases that assert `"Herb…"` are not weakened or
deleted — they are updated in place to assert the new, stricter behaviour
(no ellipsis at all), which is a tightening, not a loosening, of what the
test checks.
