# Design Document

## Overview

The Hallowed Grounds web app is a React 19 + TypeScript + Vite single-page app in a new `frontend/` folder, independent of the existing `backend/` package. It renders a Header, a Plan_View (SVG, ~60% width) and a Chat_Panel (~40% width), talking only to four Backend endpoints: `GET /api/designs`, `POST /api/designs`, `GET /api/designs/:id`, `POST /api/chat`. All request/response shapes are taken directly from the Backend code, not re-invented:

- `GET /api/designs` → `DesignSummary[]` (`backend/src/routes/designs.ts::handleListDesigns`, shape from `src/types.ts::DesignSummary`: `{ id, name, postcode }`).
- `POST /api/designs` body `{ name, postcode, lotWidth, lotDepth, northAngle? }` (validated by `backend/src/validation/createDesign.ts::validateCreateDesign`) → 201 with a full `Design` object (`src/types.ts::Design`).
- `GET /api/designs/:id` → 200 with a full `Design`, or 404 `{ error }` when not found (`backend/src/mcp/designNotFound.ts`).
- `POST /api/chat` body `{ designId, messages: { role: 'user'|'assistant', content: string }[] }` (validated by `backend/src/validation/chatRequest.ts::validateChatRequest`) → 200 with `{ reply: string, toolCalls: ToolCallRecord[], design: Design | null }` (`backend/src/routes/chat.ts::handleChat`, `backend/src/agent/types.ts::ToolCallRecord`).
- Every non-2xx response is `{ error: string }`, built by `backend/src/server.ts::toErrorBody` (error text truncated to 500 characters server-side; the Web_App does not need to re-truncate).

The frontend never talks to MCP or Claude directly; the Backend is the only server it knows about, reached through a same-origin `/api` path that Vite proxies to `http://localhost:3000` in development (Requirement 1).

The plan view renders `Design.lotBoundary`, `Design.beds` (polygon + name + surface) and ignores `structures` and `plantPlacements`, which exist on the `Design` type but are out of scope per the Introduction. A single pure `Plan_Transform` function (Requirement 5) converts plan metres to SVG pixels, implementing the y-flip from `.kiro/steering/structure.md`'s coordinate convention: plan (0,0) is the lot's bottom-left, x increases right, y increases up; screen y increases down.

## Architecture

### Project layout

```
frontend/
├── package.json          # scripts: dev, build, test, typecheck
├── vite.config.ts         # /api proxy -> http://localhost:3000
├── tsconfig.json
├── index.html
├── src/
│   ├── main.tsx
│   ├── App.tsx                      # layout: Header / PlanView / ChatPanel, top-level state
│   ├── styles/
│   │   └── theme.css                # Theme_File: all CSS custom properties, :root
│   ├── api/
│   │   ├── client.ts                 # Api_Client: getDesigns, getDesign, createDesign, postChat
│   │   ├── errors.ts                  # ApiError class + status-to-message mapping
│   │   └── types.ts                   # Design, DesignSummary, Bed, ToolCallRecord, ChatResponse (mirrors backend types)
│   ├── plan/
│   │   ├── transform.ts               # Plan_Transform: pure fn, no React
│   │   ├── transform.test.ts
│   │   ├── transform.property.test.ts
│   │   ├── scaleBar.ts                # pure helper: pick scale-bar length
│   │   └── PlanView.tsx               # SVG rendering component
│   ├── chat/
│   │   ├── conversation.ts            # pure reducer: Conversation state transitions
│   │   ├── conversation.test.ts
│   │   ├── useChat.ts                 # hook wiring conversation.ts + Api_Client + Conversation_Counter stale-response guard
│   │   └── ChatPanel.tsx
│   ├── header/
│   │   ├── DesignSelector.tsx
│   │   ├── NewDesignForm.tsx
│   │   ├── validation.ts              # pure validators for the four form fields
│   │   └── Header.tsx
│   └── test/
│       └── setup.ts                   # RTL + jsdom setup for Vitest
```

Rationale for this layout versus the steering doc's generic `src/features/*` recommendation: the steering doc describes the eventual multi-feature app (editor/plants/climate/simulation). This spec delivers one cohesive screen, so folders are organized by concern (`api`, `plan`, `chat`, `header`) rather than by a `features/` indirection that would only contain one feature today. This keeps pure logic (`transform.ts`, `conversation.ts`, `validation.ts`) separate from components, which is what makes Requirement 5's property test and Requirement 12's unit tests straightforward to target.

### Dependencies (Requirements 1.1, 1.6, 1.7)

Versions below were checked with `npm view` on the day this design was updated.

| Package | Version | Notes |
|---|---|---|
| `react`, `react-dom` | 19.3.1 | Current stable. |
| `vite` | 8.3.8 | Node `^20.19.0 \|\| >=22.12.0`. |
| `@vitejs/plugin-react` | 6.3.0 | Peer `vite ^8.0.0`, matches Vite 8. |
| `vitest` | 5.1.2 | Peer `vite ^6.4 \|\| ^7 \|\| ^8`, so it works with Vite 8. Node `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0`. |
| `@testing-library/react` | 16.3.3 | Peers `react`/`react-dom` `^18 \|\| ^19`; also needs `@testing-library/dom ^10` and `@types/react`/`@types/react-dom`. |
| `jsdom` | 31.0.1 | Test environment. Node `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0`. |
| `fast-check` | 4.11.0 | Property tests. |

No dependency requires React 18, so no fallback to React 18 is needed and Requirement 1.7 does not apply. If an install-time check shows otherwise, the implementer must record the dependency and the reason here before using React 18.

`package.json` uses `^` ranges for all of these. The implementer must re-check each version with `npm view <package> version engines peerDependencies` at install time and keep Vite, `@vitejs/plugin-react` and Vitest on compatible majors (Vite 8, plugin-react 6, Vitest 5 as above).

**Node requirement:** the strictest engine is Vitest 5 and jsdom 31, which need Node 22.22.2 or newer (or 24.15+). Set `"engines": { "node": ">=22.22.2" }` in `frontend/package.json`. The machine used while writing this design runs Node 20.16.0, which is too old for Vitest 5, jsdom 31 and Vite 8 (needs 20.19+), so Node must be upgraded before `npm install` and `npm test` will work. If upgrading is not possible, the fallback is Vite 7, Vitest 3 or 4 and an older jsdom; re-check their engines with `npm view` first.

**Installed fallback (task 1.1):** the machine runs Node 20.16.0. Vite 7 and 8, `@vitejs/plugin-react` 5 and 6, and jsdom 27+ all need Node 20.19+ or 22.12+, so they were not usable. `frontend/package.json` uses these versions instead, all of which support Node 20: `vite` ^6.4.6, `@vitejs/plugin-react` ^4.7.0 (peer vite up to 7), `vitest` ^3.2.7 (same version as `backend/`), `jsdom` ^26.1.0 (Node >=18). `react`/`react-dom` ^19.1.10, `@testing-library/react` ^16.3.3, `@testing-library/dom` ^10.4.2, `fast-check` ^4.11.0, `typescript` ^5.9.3 are unchanged. `engines.node` is `>=20` (matching `backend/`) instead of `>=22.22.2`. After upgrading Node to 22.22.2+, the table above can be applied by bumping these packages. No dependency forces React 18, so Requirement 1.7 does not apply.

### Component and data flow

```mermaid
flowchart LR
    subgraph App
        H[Header]
        PV[PlanView]
        CP[ChatPanel]
    end
    App -- currentDesign, loading, error --> H
    App -- currentDesign --> PV
    App -- currentDesign id --> CP
    H -- onSelectDesign / onCreateDesign --> App
    CP -- onDesignUpdated --> App
    App -- getDesigns/getDesign/createDesign --> AC[Api_Client]
    CP -- postChat --> AC
    AC -- fetch '/api/...' --> BE[(Backend)]
```

`App.tsx` owns the single source of truth: `currentDesign: Design | null`, `designSummaries: DesignSummary[]`, header loading/error state. `ChatPanel` owns the `Conversation` (Requirement 7.3: browser state only, never persisted) and calls back into `App` with a replacement `Design` when a non-stale `Chat_Response.design` is non-null (Requirement 9), and with nothing when it is null or the response is discarded as stale, so there is a single place where "redraw the plan" happens.

### Request lifecycle and the stale-response guard (Requirements 7.9, 7.10, 7.11)

The guard is a `Conversation_Counter`: a whole number in browser state (never persisted) that starts at 0 and increases by one every time the Conversation is reset. A reset happens when the user switches to a different Design, chooses the same Design again after switching away, or creates a new Design.

1. **Capture at send time.** `send` reads the current counter and holds it in a local `const tag` for that request (7.9).
2. **Compare at response time.** When `postChat` settles, success or failure, the async callback compares `tag` to the *current* counter. The current value is read through a ref (`counterRef.current`), because the callback closes over the render in which `send` ran and would otherwise see an outdated counter. The ref is assigned from the reducer's counter in a `useLayoutEffect` that runs after every commit.
3. **Discard silently on mismatch.** If `tag !== counterRef.current`, the callback returns immediately. It appends no message, sets no Tool_Call_Steps, sets no error, does not call `onDesignUpdated`, and so causes no Plan_View redraw (7.11). This holds for failed requests too: a late error from an abandoned Conversation is never displayed.
4. **Apply on match.** Otherwise the response is applied as described under `useChat`.

**Why comparing `designId` is wrong.** A guard that compares the `designId` the request was sent for with the currently loaded `designId` fails in one case: the user is on Design A, sends a message, switches to Design B, then switches back to A while the request is still pending. Both the request's `designId` and the current `designId` are A, so the guard would accept the reply. But the Conversation was cleared twice in between (7.4), and the reply answers a Conversation that no longer exists. It would be appended to the fresh Conversation for A, its tool steps would show, and its `design` could redraw the Plan_View. The counter changes on every reset regardless of which Design is loaded, so the old request's tag never matches again. Requirement 7.11 states this case explicitly ("including when the loaded Design has the same `id`"), and Requirement 12.10 requires a test for it.

Resetting also implements Requirement 7.4 (clear Conversation, tool steps and error): `useChat` runs the reset whenever the `designId` it is given changes, and each reset increments the counter. Choosing the already-loaded Design in the selector is not a switch and does not reset.

## Components and Interfaces

### `api/types.ts`

The frontend keeps its own copy of `Design`, `DesignSummary`, `Bed` and `ToolCallRecord` (plus `ChatResponse` and the supporting types) in `frontend/src/api/types.ts` (Requirement 1.8). The file starts with a header comment naming the sources it mirrors:

```ts
// Mirrors the Backend wire types. Keep in sync by hand with:
//   - src/types.ts (repo root): Design, DesignSummary, Bed, Structure, PlantPlacement
//   - backend/src/agent/types.ts: ToolCallRecord
// Do not import from those files.
```

Rules (Requirement 1.9):
- Source files in `frontend/` import only from within `frontend/` and from installed npm packages. There are no cross-project imports (no `../backend/...`, no `../../src/types`).
- There is no shared package between frontend and backend.
- Drift between the copy and the Backend types is caught by reviewing `frontend/src/api/types.ts` against the two source files when either changes. No tooling enforces this.

```ts
export type Point = [number, number];
export type Surface = 'mulch' | 'gravel';

export interface Bed { id: string; name: string; polygon: Point[]; surface: Surface }
export interface Structure { id: string; name: string; type: 'house' | 'shed' | 'fence'; polygon: Point[] }
export interface PlantPlacement { id: string; plantId: string; bedId: string; position: Point; spread: number }

export interface Design {
  id: string; name: string; postcode: string; northAngle: number;
  lotBoundary: Point[]; structures: Structure[]; beds: Bed[]; plantPlacements: PlantPlacement[];
}
export interface DesignSummary { id: string; name: string; postcode: string }

export interface ToolCallRecord { name: string; arguments: Record<string, unknown>; status: 'ok' | 'error' }
export interface ChatResponse { reply: string; toolCalls: ToolCallRecord[]; design: Design | null }
export interface ChatMessage { role: 'user' | 'assistant'; content: string }
```

### `api/errors.ts` — `ApiError`

```ts
export type ApiErrorKind =
  | { kind: 'bad_request'; message: string }       // 400
  | { kind: 'not_found'; message: string }          // 404
  | { kind: 'bad_gateway'; message: string }        // 502
  | { kind: 'unavailable'; message: string }        // 503
  | { kind: 'http_error'; status: number; message: string } // other non-2xx
  | { kind: 'network'; message: string }            // fetch threw / offline
  | { kind: 'unreadable'; message: string };        // 2xx with invalid JSON body

export class ApiError extends Error {
  readonly info: ApiErrorKind;
  constructor(info: ApiErrorKind) { super(info.message); this.info = info; }
}
```

`client.ts` is the only place that constructs `ApiError`, satisfying Requirement 10.9 (never throw a non-`ApiError`). Default per-status messages (used when the body has no readable `error` string, Requirement 10.10):

| Status | Default message |
|---|---|
| 400 | "The request was not accepted." |
| 404 | "The design was not found." |
| 502 | "The groundskeeper or the design service failed. You can try again." |
| 503 | "The design service is unavailable. Try again later." |
| other non-2xx | `` `The server returned an unexpected error (status ${status}).` `` |
| network failure | "The backend could not be reached." |
| unreadable 2xx body | "The backend returned an unreadable reply." |

When the body does carry a readable `error` string, Requirements 10.3–10.4 require it to be included verbatim in the shown message (e.g. "The request was not accepted: {error}"); 502/503 messages are fixed copy per 10.5–10.6 and do not interpolate the body text.

### `api/client.ts` — `Api_Client`

```ts
export async function getDesigns(): Promise<DesignSummary[]>;
export async function getDesign(id: string): Promise<Design>;
export async function createDesign(input: { name: string; postcode: string; lotWidth: number; lotDepth: number; northAngle: number }): Promise<Design>;
export async function postChat(input: { designId: string; messages: ChatMessage[] }): Promise<ChatResponse>;
```

Internals: a single `request(path, init)` helper that always targets a `/api/...` path on the current origin (Requirement 1.4), parses the body as JSON, and on any failure (network throw, non-2xx status, invalid JSON on 2xx) throws the appropriate `ApiError` per the table above. `createDesign` sends exactly `{ name, postcode, lotWidth, lotDepth, northAngle }` with `postcode` as a string and the rest as numbers, matching `validateCreateDesign`'s expectations. `postChat` sends `{ designId, messages }` where `messages` is the full Conversation mapped to `{ role, content }`, matching `validateChatRequest`.

### `plan/transform.ts` — `Plan_Transform`

```ts
export interface BoundingBox { minX: number; minY: number; width: number; height: number }
export interface PanelSize { width: number; height: number }

export interface PlanTransformResult {
  scale: number; // pixels per metre
  toScreen: (p: Point) => [number, number];
  toPlan: (p: [number, number]) => Point; // inverse, for the round-trip property
}

export type PlanTransformOutcome = { ok: true; value: PlanTransformResult } | { ok: false; error: string };

export function createPlanTransform(box: BoundingBox, panel: PanelSize, margin: number): PlanTransformOutcome;
```

Computation: `scale = min((panel.width - 2*margin) / box.width, (panel.height - 2*margin) / box.height)`, clamped to be positive and finite (Requirement 5.2, 5.9). The fitted lot rectangle is `scale * box.width` by `scale * box.height`, centred in the panel (5.3): `offsetX = (panel.width - scale*box.width) / 2`, `offsetY = (panel.height - scale*box.height) / 2`. Forward mapping:

```
screenX = offsetX + (plan.x - box.minX) * scale
screenY = offsetY + (box.minY + box.height - plan.y) * scale   // y flip
```

This sends plan `(box.minX, box.minY)` (the lot's bottom-left) to screen `(offsetX, offsetY + scale*box.height)` — the bottom-left of the fitted rectangle (5.4) — and sends a larger plan y to a smaller screen y (5.5), a larger plan x to a larger screen x (5.6). `toPlan` is the algebraic inverse, used only by the round-trip property test (5.8) and not by production rendering code. `createPlanTransform` returns `{ ok: false, error }` when `box.width`/`box.height` are not finite positive numbers, or when `panel.width - 2*margin`/`panel.height - 2*margin` are not positive (5.9).

`PlanView.tsx` calls `createPlanTransform` with `box` derived from `Design.lotBoundary`'s min/max extent, observes its own size with a `ResizeObserver` (6.7), and on `{ ok: false }` renders nothing but the "choose or create a design" / size-unavailable fallback rather than throwing.

### `plan/scaleBar.ts`

```ts
export const SCALE_BAR_OPTIONS = [1, 2, 5, 10, 20, 50] as const;
export function pickScaleBarLength(panelWidthPx: number, scale: number): number;
```

Picks the largest option whose `option * scale` (pixels) is `<= panelWidthPx / 4` (Requirement 6.5), defaulting to the smallest option if none fit.

### `plan/PlanView.tsx`

Renders an `<svg role="img" aria-label={...}>` (Requirement 13.3–13.4: label includes the Design's name when loaded, otherwise a fixed "no design loaded" string). Draws, in order: lawn-coloured background rect for the lot's bounding area, the lot boundary as a closed `<polygon>`, each valid Bed (`polygon.length >= 3`, 6.8 skips the rest) as a filled `<polygon>` coloured by `var(--surface-{mulch|gravel})` plus its name as centred `<text>` at the polygon's bounding-box centre, the Scale_Bar line + label, and the Compass_Arrow rotated `northAngle` degrees clockwise from pointing up, labelled "N" at its head (6.6, matching the steering doc's convention directly — no separate "compass math," `northAngle` is used as the SVG rotation angle because SVG rotation is already clockwise for positive degrees and 0° already points up).

### `chat/conversation.ts` — pure reducer

```ts
export interface ConversationState {
  messages: ChatMessage[];
  counter: number; // Conversation_Counter, starts at 0
}
export type ConversationAction =
  | { type: 'submit_user'; content: string }
  | { type: 'receive_reply'; content: string }
  | { type: 'reset' };

export const initialConversation: ConversationState = { messages: [], counter: 0 };
export function conversationReducer(state: ConversationState, action: ConversationAction): ConversationState;
export function isBlank(input: string): boolean; // trims; true for '' and whitespace-only
export function isCurrentTag(tag: number, counter: number): boolean; // tag === counter
```

`submit_user` with a blank/whitespace-only `content` is a no-op, returning the same `state` reference (Requirement 7.5). `reset` returns `{ messages: [], counter: state.counter + 1 }` (7.4, 7.10); `submit_user` and `receive_reply` never change `counter`. `isCurrentTag` is the single comparison used by the stale-response guard (7.11). This isolates the "append message" and counter logic from network and React effect concerns so it is unit-testable without mocking `fetch` (Requirement 12.4).

### `chat/useChat.ts`

Hook holding `ConversationState` (messages and Conversation_Counter), `pending: boolean`, `toolSteps: ToolCallRecord[] | null`, `error: ApiError | null`, and a `counterRef` that mirrors `state.counter` for use inside async callbacks. Exposes:

```ts
function useChat(designId: string | null, onDesignUpdated: (d: Design) => void): {
  state: ConversationState;
  pending: boolean;
  toolSteps: ToolCallRecord[] | null;
  error: ApiError | null;
  send: (text: string) => void;
};
```

`send`: if `designId` is null, blank input, or already `pending`, does nothing (7.6, 7.7). Otherwise it captures `const tag = counterRef.current` (7.9), dispatches `submit_user`, clears `toolSteps`/`error`, sets `pending`, and calls `postChat({ designId, messages: [...state.messages, newMessage] })`.

When the promise settles, success or failure, the callback first checks `isCurrentTag(tag, counterRef.current)`. If it is false, the callback returns without touching any state: no message, no tool steps, no error, no `onDesignUpdated` call (7.11). The `pending` flag is also left to the reset, which sets it back to false, so a discarded response cannot clear the pending state of a newer request.

If the tag is current: on success the hook dispatches `receive_reply`, sets `toolSteps` from the response, clears `pending`, and calls `onDesignUpdated` when `response.design` is non-null (9.1–9.2). On failure it keeps the user message (already in state from the optimistic dispatch), does not append an assistant message, clears `pending`, and sets `error` to the `ApiError` (7.8).

Reset: a `useLayoutEffect` keyed on `designId` dispatches `reset` (clearing messages and incrementing the counter), clears `toolSteps` and `error`, and sets `pending` to false (7.4, 7.10). Any change of `designId`, including A → B → A, runs it, so switching away and back increments the counter twice. A second `useLayoutEffect` with no dependency array assigns `counterRef.current = state.counter` after every commit. Both run synchronously during commit, before any queued network callback can run, so the ref is never behind the counter when a response is checked.

### `chat/ChatPanel.tsx`

Renders the Conversation list (8.1), a "thinking" indicator while `pending` (10.1–10.2), the tool-call list under the latest assistant reply when non-empty (8.2–8.4), the error message when `error` is set, and the input box + send button, disabled when no design is loaded (7.7) or while pending (10.1). Enter key in the input triggers the same submit path as the send button (13.1). After each render where the message list grew, scrolls the container to the bottom (8.5) via a `ref` + `useEffect` keyed on `state.messages.length`.

Tool_Call_Step labels: a small lookup from backend tool name (`list_designs`, `create_design`, `get_design`, `add_bed`, `remove_item` — the Tool_Allowlist named in the backend MCP tool defs, per `src/server.ts`) to a short readable label (e.g. `add_bed` → "Added a bed"), falling back to the raw name for anything unrecognised, with an ok/error marker driven by `status` (8.3).

### `header/validation.ts`

```ts
export function validateName(v: string): string | null;        // null = valid; else message naming the field
export function validatePostcode(v: string): string | null;     // exactly 4 digits, mirrors backend's /^\d{4}$/
export function validateLotDimension(v: string, field: 'lot width' | 'lot depth'): string | null;
export function validateNorthAngle(v: string): string | null;   // finite, 0..359
```

These mirror `backend/src/validation/createDesign.ts` exactly (same bounds) so the form can show per-field messages without a round trip, while the Backend remains the final authority (Requirement 4.4–4.7).

### `header/NewDesignForm.tsx` / `DesignSelector.tsx` / `Header.tsx`

`NewDesignForm` validates all four fields on submit; on any failure shows that field's message and does not call `createDesign` (4.4–4.7). On submit success (201), calls back to `App` with the new `Design`, which: loads it, redraws the Plan_View, adds a `DesignSummary` derived from it to the Design_Selector's list, selects it, and resets the chat hook (4.3 — reusing the same "switch design" path as selecting an existing design, since both just replace `currentDesign`; the chat hook then resets and increments the Conversation_Counter because its `designId` input changes). Disables its submit button while its own request is pending (4.8); on failure shows the `ApiError` message and keeps the entered field values (4.9 — the form is uncontrolled-reset only on success). `DesignSelector` shows "No designs yet" when the list is empty (3.4) and is a labelled `<select>` (13.2).

### `App.tsx`

Holds `designSummaries`, `currentDesign`, `headerLoading`, `headerError`. On mount, calls `getDesigns()`; on selector change, calls `getDesign(id)`, showing the Header loading indicator while either request is pending (3.3) and, on failure, showing the `ApiError` message in the Header while leaving `currentDesign` untouched (3.5). Renders the responsive grid described in Requirement 2 (see theme/CSS below) and passes `currentDesign` down to `PlanView` and `currentDesign?.id ?? null` down to `ChatPanel`.

### `styles/theme.css` — Theme_File

All colours, font families, font sizes and spacing as `:root` custom properties (11.1, 11.4), including `--surface-mulch`, `--surface-gravel`, `--color-lawn`, `--color-lot-outline`, `--color-scale-bar`, `--color-compass` (11.3). Every other stylesheet/component references only `var(--name)`. The one exception, per Requirement 11.2, is the 800px breakpoint:

```css
@media (min-width: 800px) {
  .app-layout { grid-template-columns: 60% 1fr; grid-template-rows: auto 1fr; }
}
```

below which `.app-layout` stacks `PlanView` above `ChatPanel` at full width (2.4).

## Data Models

The frontend introduces no new persisted data models; it consumes the Backend's `Design` / `DesignSummary` / `ChatResponse` shapes verbatim (see `api/types.ts` above) and adds only client-side, in-memory view state:

```ts
// App-level
interface AppState {
  designSummaries: DesignSummary[];
  currentDesign: Design | null;
  headerLoading: boolean;
  headerError: ApiError | null;
}

// Chat-level (per useChat instance, keyed by designId)
interface ConversationState {
  messages: ChatMessage[]; // role/content only; never written to storage (7.3)
  counter: number;         // Conversation_Counter: +1 on every reset, never persisted (7.9, 7.10)
}
// useChat also keeps counterRef: MutableRefObject<number>, mirroring state.counter for async callbacks.
// Each in-flight request holds its own `tag: number`, the counter value captured at send time.
```

`BoundingBox` and `PanelSize` (declared above) are the only other data shapes, both pure geometry inputs to `Plan_Transform` with no persistence.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Plan point round-trip through the transform

For any valid lot bounding box, panel size and margin that produce an `ok` `Plan_Transform` result, and for any plan point, converting that point to screen coordinates with `toScreen` and back with `toPlan` SHALL return a point within 1e-9 metres of the original plan point on both axes.

**Validates: Requirements 5.8**

### Property 2: Points inside the lot stay inside the panel margin

For any valid lot bounding box, panel size and margin that produce an `ok` `Plan_Transform` result, and for any plan point inside (or on the boundary of) the lot bounding box, `toScreen` SHALL produce a screen point whose distance to each of the four panel edges is at least the margin (within floating-point tolerance).

**Validates: Requirements 5.7**

### Property 3: Larger plan y always maps to smaller or equal screen y, larger plan x to larger or equal screen x

For any valid `Plan_Transform` result and any two plan points `p1`, `p2` with the same x, if `p1.y > p2.y` then `toScreen(p1).y <= toScreen(p2).y`; and for any two plan points with the same y, if `p1.x > p2.x` then `toScreen(p1).x >= toScreen(p2).x`.

**Validates: Requirements 5.5, 5.6**

### Property 4: Invalid geometry always produces an error result, never a thrown exception or NaN

For any lot bounding box width/height that is not a finite number greater than 0, or any panel/margin combination that leaves no positive width or height after the margin, `createPlanTransform` SHALL return `{ ok: false }` with a non-empty `error` string, and SHALL NOT throw.

**Validates: Requirements 5.9**

### Property 5: Submitting a blank or whitespace-only message never changes the Conversation

For any `ConversationState` and any string composed entirely of whitespace (including the empty string), dispatching `submit_user` with that string SHALL leave `state.messages` referentially/structurally unchanged.

**Validates: Requirements 7.5**

### Property 6: Submitting a non-blank message always appends exactly one user message

For any `ConversationState` and any non-blank string, dispatching `submit_user` with that string SHALL produce a new state whose `messages` array is the original array plus exactly one new entry with `role: 'user'` and `content` equal to the submitted string.

**Validates: Requirements 7.1**

### Property 7: Receiving a reply always appends exactly one assistant message

For any `ConversationState` and any string, dispatching `receive_reply` with that string SHALL produce a new state whose `messages` array is the original array plus exactly one new entry with `role: 'assistant'` and `content` equal to that string.

**Validates: Requirements 7.2**

### Property 8: Every non-2xx Api_Client failure path yields an ApiError, never another throwable

For any mocked `fetch` response with a status in `{400, 404, 502, 503}` or any other non-2xx status, any JSON or non-JSON body, or a rejected `fetch` promise (network failure), calling any `Api_Client` function SHALL reject with an instance of `ApiError` whose `info.kind` matches the status category, and SHALL NOT reject with any other value.

**Validates: Requirements 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9**

### Property 9: Missing or unreadable `error` field always falls back to the default message for that status

For any non-2xx status in `{400, 404, 502, 503}` and any response body that is valid JSON but lacks a string `error` field (missing, wrong type, or object omitted entirely), the resulting `ApiError`'s message SHALL equal the documented default message for that status.

**Validates: Requirements 10.10**

### Property 10: Reset clears messages and increments the Conversation_Counter by exactly one

For any `ConversationState` (any messages, any counter), dispatching `reset` SHALL produce a state with an empty `messages` array and a `counter` equal to the previous counter plus one. For any `ConversationState`, `submit_user` and `receive_reply` SHALL leave `counter` unchanged.

**Validates: Requirements 7.4, 7.10**

### Property 11: A response tagged before any reset is never current afterwards

For any `ConversationState`, let `tag` be its `counter` at send time. For any sequence of one or more `reset` actions (and any interleaved `submit_user` or `receive_reply` actions) applied afterwards, `isCurrentTag(tag, finalState.counter)` SHALL be false. The Design that is loaded is not an input to this property, so it covers switching away and back to the same Design. For any sequence with no `reset`, `isCurrentTag(tag, finalState.counter)` SHALL be true.

**Validates: Requirements 7.9, 7.10, 7.11**

### Redundancy reflection

The prework (recorded via the `prework` tool) classified each acceptance criterion; the properties above are the result of consolidating raw per-criterion candidates:

- The transform's four geometric guarantees (bottom-left mapping, y-flip, x-direction, centring) were on inspection reducible to three independent properties (round-trip, margin containment, monotonicity in x/y), since bottom-left-mapping and centring are both corollaries of the same affine formula already exercised by the round-trip property at the box corners — so they are covered as unit tests (specific corner examples) rather than separate properties, avoiding a redundant fourth geometric property.
- "Append user message" and "append assistant message" looked at first like one property parameterized by role, but the two reducer actions have independent code paths (one guards blankness, one does not), so they are kept as two properties (5/6 vs 7) rather than merged, since merging would hide the blank-guard behavior that only applies to `submit_user`.
- Properties 10 and 11 are kept separate. Property 10 pins down what a single `reset` does. Property 11 is the stale-response guarantee over arbitrary action sequences, and it fails for a `designId`-based guard (A → B → A) but passes for the counter. The end-to-end behavior (no message, tool step, error or redraw for a discarded response) needs the hook and the Api_Client mock, so it is an example test (12.10), not a property.
- All seven HTTP-status error-handling criteria (10.3–10.9) reduce to one property over "status category + arbitrary body," because the Api_Client's status-to-ApiError mapping is a single pure function; testing each status as a branch of one property is more thorough than seven near-duplicate example tests and is exactly what PBT is for (wide input variation, same code path).
- The "default message when `error` is unreadable" criterion (10.10) is kept separate from Property 8 because it is a cross-cutting concern over the *body*, independent of status, and conflating it with Property 8 would require every generated body in Property 8 to also probe the default-message edge case, diluting both.

## Error Handling

- **Network layer (`api/client.ts`)**: every `fetch` call is wrapped; a thrown/rejected `fetch` (offline, DNS failure, CORS) becomes `ApiError{kind:'network'}`. A non-2xx response attempts to parse the JSON body for an `error` string; parse failure or a missing/non-string `error` field falls back to the status's default message (Property 9). A 2xx response whose body fails `JSON.parse` becomes `ApiError{kind:'unreadable'}` (10.8). Response status is matched against the fixed set `{400, 404, 502, 503}` first; anything else non-2xx becomes `ApiError{kind:'http_error', status}` carrying the status code in its message (10.7).
- **Header (list/get design)**: `App` catches `ApiError` from `getDesigns`/`getDesign`, sets `headerError`, and — for `getDesign` specifically — leaves `currentDesign` untouched so the previously loaded plan stays on screen (3.5).
- **New_Design_Form**: client-side validation (mirroring the backend's rules) runs before any network call and blocks the request entirely on failure (4.4–4.7), so `ApiError` handling in this form only needs to cover the `createDesign` call itself (4.9): on catch, show the message and leave the typed values in the uncontrolled inputs (no reset).
- **Chat**: `useChat`'s `send` catches `ApiError` from `postChat`; if the response is not stale, the user's message stays in the Conversation, no assistant message is appended, and `error` is surfaced in `ChatPanel` (7.8). Stale responses (those whose captured tag differs from the current Conversation_Counter, read via `counterRef`) are silently dropped, success or failure alike (7.11). This is a discard, not a displayed error, since the user has already moved on. The check uses the counter and not the `designId`, so it also drops a response that arrives after the user switched away and back to the same Design.
- **Rendering guards**: `PlanView` treats an `{ ok: false }` `Plan_Transform` result and a `null` `currentDesign` as the same "nothing to draw" case, falling back to the placeholder message (2.3) rather than letting a `NaN` or thrown error reach the SVG. Beds with fewer than 3 polygon points are filtered out before rendering rather than throwing (6.8).

## Testing Strategy

**Tooling**: Vitest + React Testing Library for component/unit tests (12.1), on React 19 (1.6), `fast-check` for property-based tests, run as part of the same `npm test` (`vitest run`) command — no separate PBT command. Each property test runs a minimum of 100 iterations and carries a comment tag `Feature: hallowed-grounds-web-app, Property N: <property text>` referencing the property above it validates.

**Unit and integration tests** (concrete examples, edge cases, DOM/component wiring):
- `plan/transform.test.ts`: plan `(0,0)` maps to the bottom-left of the fitted lot for a lot boundary starting at `(0,0)`; a larger plan y maps to a smaller screen y for a concrete pair; the fitted lot sits within the panel minus margin for a concrete box/panel; `createPlanTransform` returns `{ ok: false }` for a zero-width box and for a margin that exceeds the panel (12.2).
- `plan/transform.property.test.ts`: Properties 1–4 above (12.3).
- `chat/conversation.test.ts`: appending user/assistant messages, blank-input no-op, `reset` increments the counter (12.4, also covered as Properties 5–7 and 10 for broad input coverage; the unit tests pin down the exact concrete shape of a `submit_user`/`receive_reply`/`reset` transition as a readable example).
- `chat/conversation.property.test.ts`: Properties 5–7, 10 and 11.
- `chat/useChat` tests (via `ChatPanel` RTL tests or a small hook-test harness, with `postChat` mocked to return promises the test resolves by hand): sending includes the whole Conversation plus `designId` in the `postChat` call, clearing on design switch, ignoring submissions while `pending`, keeping the user message after a failure, and discarding a response whose tag no longer equals the Conversation_Counter (12.4).
- **Switch away and back while pending (12.10)**: render with Design A loaded, send a message (deferred `postChat` promise, response carries a non-null `design` and one tool call), switch to Design B, switch back to A, then resolve the deferred promise. Assert that no assistant message is appended, no Tool_Call_Step is shown, no error is shown, and the Plan_View is not redrawn (the SVG still shows A's original content). Repeat with the promise rejected with an `ApiError`, and assert no error is shown. A guard that compares `designId` fails this test, because the request's `designId` and the current `designId` are both A.
- `api/client.test.ts`: Property 8 covers the status/body matrix; a handful of named unit tests pin the exact default messages for 400/404/502/503 as documented examples, plus the "another non-2xx status" and "network failure" cases named in 12.5.
- `plan/PlanView.test.tsx` (RTL): a `ChatResponse` with a non-null `design` triggers a redraw (asserted via the SVG's rendered bed/lot elements or accessible name changing); tool steps render with distinct ok/error markers (12.6).
- `header/NewDesignForm.test.tsx`: each of the four invalid-value cases from 4.4–4.7 is asserted to block the request and show the right field's message (12.7).
- `plan/PlanView.compass.test.tsx`: `northAngle` 0/90/180 produce the documented rotation (top/right/bottom) (12.8).
- `chat/ChatPanel.test.tsx` / `header` accessibility tests: Enter-to-send behaves like the send button; every input named in 13.2 has a label or accessible name; the Plan_View SVG's accessible name includes the Design's name when loaded and a fixed "no design loaded" string otherwise (12.9).

**Why PBT is scoped to `transform.ts`, `conversation.ts` and `api/client.ts` only**: these are the app's three pure-logic modules with wide input spaces and clear invariants (geometry, state transitions, status-to-error mapping). The remaining code (`PlanView`, `ChatPanel`, `NewDesignForm`, `Header`) is UI rendering and wiring, better covered by RTL example/snapshot-style tests per the "when PBT is not appropriate" guidance — rendering output for a given Design is checked by concrete examples (does this bed appear, does this marker appear), not by a universal property over arbitrary React trees.
