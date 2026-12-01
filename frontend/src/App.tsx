import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { arrangeBed, clearPlants, getDesign, getDesigns, removeItem, setKeep, setLouvres, setPets } from './api/client';
import { ApiError } from './api/errors';
import { isFreshResponse } from './api/requestGuard';
import type { CheckResult, Design, DesignSummary, Warning } from './api/types';
import { ChatPanel } from './chat/ChatPanel';
import { Header } from './header/Header';
import { initialSaveStatus, saveStatusReducer } from './header/saveStatus';
import { PlanView } from './plan/PlanView';
import { INITIAL_SEASON, seasonReducer } from './plan/season';
import { useReducedMotion } from './plan/useReducedMotion';
import { SceneViewLazy } from './scene/SceneViewLazy';
import type { ViewMode } from './plan/ViewToggle';
import { newWarnings } from './plants/newWarnings';
import { panelReducer } from './plants/panelState';
import { petFilteredResult } from './plants/petFilter';
import { loadPanelState, savePanelState, type PanelStorage } from './plants/panelStorage';
import { ShoppingListPanel } from './plants/ShoppingListPanel';
import { useCheckResult } from './plants/useCheckResult';
import { WarningsPanel } from './plants/WarningsPanel';
import './App.css';

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError({ kind: 'network', message: 'The backend could not be reached.' });
}

function summaryOf(d: Design): DesignSummary {
  return d.draftOf === undefined
    ? { id: d.id, name: d.name, postcode: d.postcode }
    : { id: d.id, name: d.name, postcode: d.postcode, draftOf: d.draftOf };
}

// Reading window.localStorage can itself throw (blocked storage), so it is read inside try/catch.
function safeLocalStorage(): PanelStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function App() {
  // Loaded once on page load. Design switches never dispatch a panel action, so open state is unchanged by them.
  const [panels, dispatchPanel] = useReducer(panelReducer, undefined, () => loadPanelState(safeLocalStorage()));
  useEffect(() => {
    savePanelState(safeLocalStorage(), panels);
  }, [panels]);
  const toggleChat = useCallback(() => dispatchPanel({ type: 'toggle', panel: 'chat' }), []);
  const toggleWarnings = useCallback(() => dispatchPanel({ type: 'toggle', panel: 'warnings' }), []);
  const toggleShopping = useCallback(() => dispatchPanel({ type: 'toggle', panel: 'shopping' }), []);
  const [designSummaries, setDesignSummaries] = useState<DesignSummary[]>([]);
  const [currentDesign, setCurrentDesign] = useState<Design | null>(null);
  const [headerLoading, setHeaderLoading] = useState(false);
  const [headerError, setHeaderError] = useState<ApiError | null>(null);
  // Conversation_Counter, reported by ChatPanel; tags Check_Result requests.
  const [counter, setCounter] = useState(0);
  const check = useCheckResult(currentDesign, counter);
  // Saving the access code in the header clears the access message in the chat.
  const clearAccessPromptRef = useRef<() => void>(() => {});
  const handleClearAccessPromptReady = useCallback((clear: () => void) => {
    clearAccessPromptRef.current = clear;
  }, []);
  const handleAccessCodeSaved = useCallback(() => clearAccessPromptRef.current(), []);
  // pet_toxic warnings, and so the skulls, are shown only while Pets is on. The server result is unchanged.
  const hasPets = currentDesign?.hasPets;
  const shownResult = useMemo(() => petFilteredResult(check.result, hasPets), [check.result, hasPets]);
  // Warnings reopen rule: compare (placementId, kind) pairs with the last successful result for the same design.
  // `previousWarnings.designId` is null until a baseline exists; a different design id means the next result is a baseline.
  const previousWarnings = useRef<{ designId: string | null; pairs: Pick<Warning, 'placementId' | 'kind'>[] }>({
    designId: null,
    pairs: [],
  });
  const lastSeenResult = useRef<CheckResult | null>(null);
  const [reopenMessage, setReopenMessage] = useState('');
  useEffect(() => {
    if (check.loading || check.error) return;
    const result = shownResult;
    const designId = currentDesign?.id ?? null;
    if (!result || designId === null || result === lastSeenResult.current) return;
    lastSeenResult.current = result;
    const prev = previousWarnings.current;
    const isBaseline = prev.designId !== designId;
    previousWarnings.current = {
      designId,
      pairs: result.warnings.map((w) => ({ placementId: w.placementId, kind: w.kind })),
    };
    if (isBaseline) return;
    if (newWarnings(prev.pairs, result.warnings).length > 0 && !panels.warnings) {
      dispatchPanel({ type: 'open', panel: 'warnings' });
      const n = result.warnings.length;
      setReopenMessage(`Warnings panel reopened: ${n} ${n === 1 ? 'warning' : 'warnings'}`);
    }
  }, [shownResult, check.loading, check.error, currentDesign, panels.warnings]);

  // Save_Status shown in the header. A newly loaded design (a new id) clears it.
  const [saveStatus, dispatchSaveStatus] = useReducer(saveStatusReducer, initialSaveStatus);
  const loadedId = currentDesign?.id ?? null;
  useEffect(() => {
    if (loadedId !== null) dispatchSaveStatus({ type: 'design_loaded' });
  }, [loadedId]);

  // Incremented by every header request or creation; a settled request only applies if it is still the latest.
  const requestSeq = useRef(0);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setHeaderLoading(true);
    setHeaderError(null);
    getDesigns()
      .then((list) => {
        if (seq !== requestSeq.current) return;
        setDesignSummaries(list);
        setHeaderLoading(false);
      })
      .catch((e: unknown) => {
        if (seq !== requestSeq.current) return;
        setHeaderError(toApiError(e));
        setHeaderLoading(false);
      });
  }, []);

  const handleSelect = useCallback((id: string) => {
    const seq = ++requestSeq.current;
    setHeaderLoading(true);
    setHeaderError(null);
    getDesign(id)
      .then((design) => {
        if (seq !== requestSeq.current) return;
        setCurrentDesign(design);
        setHeaderLoading(false);
      })
      .catch((e: unknown) => {
        if (seq !== requestSeq.current) return;
        // Keep the current Design; only show the error.
        setHeaderError(toApiError(e));
        setHeaderLoading(false);
      });
  }, []);

  const handleCreated = useCallback((design: Design) => {
    requestSeq.current++; // supersede any pending header request
    setHeaderLoading(false);
    setHeaderError(null);
    setCurrentDesign(design);
    setDesignSummaries((list) => [...list.filter((s) => s.id !== design.id), summaryOf(design)]);
  }, []);

  // create_draft switch: the chat response carries `createdDraftId`. Reload the list, load that design by id
  // and switch. Only the current design id changes; the conversation is kept.
  const draftSwitchRef = useRef<string | null>(null);
  const keepConversationFor = useCallback((id: string | null) => {
    if (id !== null && draftSwitchRef.current === id) {
      draftSwitchRef.current = null;
      return true;
    }
    return false;
  }, []);
  const handleDraftCreated = useCallback((draftId: string) => {
    const sourceId = designRef.current?.id;
    if (sourceId === undefined) return;
    const seq = ++requestSeq.current;
    const tagCounter = counterRef.current;
    const isStale = () =>
      seq !== requestSeq.current || tagCounter !== counterRef.current || designRef.current?.id !== sourceId;
    Promise.all([getDesigns(), getDesign(draftId)])
      .then(([list, draft]) => {
        if (isStale()) return;
        setDesignSummaries(list.some((s) => s.id === draft.id) ? list : [...list, summaryOf(draft)]);
        draftSwitchRef.current = draft.id;
        setCurrentDesign(draft);
      })
      .catch((e: unknown) => {
        if (isStale()) return;
        setHeaderError(toApiError(e));
      });
  }, []);
  // Replaces the Design only; the selector selection follows currentDesign.id, which is unchanged.
  const handleDesignUpdated = useCallback((design: Design) => {
    setCurrentDesign(design);
  }, []);

  const designRef = useRef<Design | null>(null);
  designRef.current = currentDesign;

  // Deliberate exception to the structure convention (chat uses the conversation counter, not design ids):
  // a pets response is compared with the id of the latest current Design, read from a ref.
  const handleSetPets = useCallback(async (next: boolean) => {
    const target = designRef.current;
    if (!target) return;
    dispatchSaveStatus({ type: 'request_started' });
    let response: Design;
    try {
      response = await setPets(target.id, next);
    } catch (e: unknown) {
      dispatchSaveStatus({ type: 'request_failed' });
      throw e;
    }
    if (designRef.current?.id !== response.id) {
      dispatchSaveStatus({ type: 'request_failed' });
      return; // design switched while in flight: discard
    }
    setCurrentDesign(response);
    dispatchSaveStatus({ type: 'request_succeeded', isDesignChange: true });
  }, []);

  // Removal and clear requests share one Request_Sequence. A response only applies when its design id equals the
  // current design id and its sequence is the latest issued (Design_Id_Guard).
  const editSeq = useRef(0);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const currentId = currentDesign?.id ?? null;
  // Season lives here so the 2D plan and the 3D scene share it. A different design always starts on Summer.
  const [season, dispatchSeason] = useReducer(seasonReducer, INITIAL_SEASON);
  useLayoutEffect(() => {
    dispatchSeason({ type: 'design_changed' });
  }, [currentId]);
  // The 2D / 3D choice is kept when the design changes.
  const [viewMode, setViewMode] = useState<ViewMode>('2d');
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    // A different design supersedes any removal in flight.
    editSeq.current++;
    setEditBusy(false);
    setEditError(null);
  }, [currentId]);

  const runEdit = useCallback(async (send: (designId: string) => Promise<Design>, mapError?: (e: ApiError) => string | null) => {
    const target = designRef.current;
    if (!target) return;
    const tag = { designId: target.id, sequence: ++editSeq.current };
    setEditBusy(true);
    setEditError(null);
    dispatchSaveStatus({ type: 'request_started' });
    const isFresh = () =>
      isFreshResponse(tag, { designId: designRef.current?.id ?? '', sequence: editSeq.current });
    try {
      const updated = await send(target.id);
      if (!isFresh() || updated.id !== tag.designId) {
        dispatchSaveStatus({ type: 'request_failed' });
        return;
      }
      setCurrentDesign(updated); // a new design object makes useCheckResult fetch once
      setEditBusy(false);
      dispatchSaveStatus({ type: 'request_succeeded', isDesignChange: true });
    } catch (e: unknown) {
      dispatchSaveStatus({ type: 'request_failed' });
      if (!isFresh()) return;
      const err = toApiError(e);
      setEditError(mapError?.(err) ?? err.message);
      setEditBusy(false);
    }
  }, []);

  const handleRemoveItem = useCallback((itemId: string) => runEdit((id) => removeItem(id, itemId)), [runEdit]);
  const handleArrangeBed = useCallback(
    (bedId: string) => {
      const bedName = designRef.current?.beds.find((b) => b.id === bedId)?.name ?? 'the bed';
      return runEdit(
        (id) => arrangeBed(id, bedId),
        (err) =>
          err.info.kind === 'http_error' && err.info.status === 409
            ? `The plants in ${bedName} do not fit in rows. Nothing was moved.`
            : null,
      );
    },
    [runEdit],
  );
  // Stop keeping: same guard and error path as a removal. A failure leaves the design, so the item stays kept.
  const handleSetKeep = useCallback(
    (itemId: string, keep: boolean) => runEdit((id) => setKeep(id, itemId, keep)),
    [runEdit],
  );
  const handleClearPlants = useCallback(() => runEdit((id) => clearPlants(id)), [runEdit]);

  // Louvre toggles. Each request is tagged with the conversation counter and the design id at send time.
  // A response is discarded when the counter or the current design has changed since.
  const counterRef = useRef(counter);
  counterRef.current = counter;
  const louvreInFlight = useRef(new Set<string>());
  const [louvreBusy, setLouvreBusy] = useState<ReadonlySet<string>>(new Set());
  const [louvreError, setLouvreError] = useState<string | null>(null);
  useEffect(() => {
    // A different design supersedes any louvre request in flight.
    louvreInFlight.current = new Set();
    setLouvreBusy(new Set());
    setLouvreError(null);
  }, [currentId]);

  const handleSetLouvres = useCallback(async (structureId: string, state: 'open' | 'closed') => {
    const target = designRef.current;
    if (!target || louvreInFlight.current.has(structureId)) return;
    const inFlight = louvreInFlight.current;
    const tagCounter = counterRef.current;
    const isStale = () =>
      inFlight !== louvreInFlight.current || tagCounter !== counterRef.current || designRef.current?.id !== target.id;
    inFlight.add(structureId);
    setLouvreBusy(new Set(inFlight));
    setLouvreError(null);
    dispatchSaveStatus({ type: 'request_started' });
    try {
      const updated = await setLouvres(target.id, structureId, state);
      if (isStale() || updated.id !== target.id) {
        dispatchSaveStatus({ type: 'request_failed' });
        return;
      }
      inFlight.delete(structureId);
      setLouvreBusy(new Set(inFlight));
      setCurrentDesign(updated); // a new design object makes useCheckResult fetch once
      dispatchSaveStatus({ type: 'request_succeeded', isDesignChange: true });
    } catch (e: unknown) {
      dispatchSaveStatus({ type: 'request_failed' });
      if (isStale()) return;
      inFlight.delete(structureId);
      setLouvreBusy(new Set(inFlight));
      setLouvreError(toApiError(e).message);
    }
  }, []);

  return (
    <div className={panels.chat ? 'app-layout' : 'app-layout app-layout--chat-collapsed'}>
      <div className="app-layout__header">
        <Header
          summaries={designSummaries}
          selectedId={currentDesign?.id ?? null}
          loading={headerLoading}
          error={headerError}
          onSelect={handleSelect}
          onCreated={handleCreated}
          design={currentDesign}
          onSetPets={handleSetPets}
          onAccessCodeSaved={handleAccessCodeSaved}
          saveStatusText={saveStatus.text}
        />
      </div>
      <main className="app-layout__plan">
        {viewMode === '3d' ? (
          <SceneViewLazy
            design={currentDesign}
            checkResult={shownResult}
            season={season}
            onSeasonChange={dispatchSeason}
            reducedMotion={reducedMotion}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onSetLouvres={handleSetLouvres}
            louvreBusy={louvreBusy}
            louvreError={louvreError}
          />
        ) : (
        <PlanView
          design={currentDesign}
          checkResult={shownResult}
          onRemoveItem={handleRemoveItem}
          onArrangeBed={handleArrangeBed}
          onClearPlants={handleClearPlants}
          editBusy={editBusy}
          editError={editError}
          onSetKeep={handleSetKeep}
          onSetLouvres={handleSetLouvres}
          louvreBusy={louvreBusy}
          louvreError={louvreError}
          season={season}
          dispatchSeason={dispatchSeason}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />
        )}
      </main>
      <aside className="app-layout__chat">
        <ChatPanel designId={currentDesign?.id ?? null} onDesignUpdated={handleDesignUpdated}
          onCounterChange={setCounter} open={panels.chat} onToggle={toggleChat}
          onDraftCreated={handleDraftCreated} keepConversationFor={keepConversationFor}
          onClearAccessPromptReady={handleClearAccessPromptReady}
          onSaveStatus={dispatchSaveStatus}
        />
      </aside>
      <section className="app-layout__plants" aria-label="Plants">
        <WarningsPanel result={shownResult} loading={check.loading} error={check.error?.message ?? null} onRetry={check.retry}
          open={panels.warnings} onToggle={toggleWarnings} />
        <ShoppingListPanel
          placements={currentDesign?.plantPlacements ?? []}
          plants={check.result?.plants ?? {}}
          postcode={currentDesign?.postcode ?? ''}
          open={panels.shopping}
          onToggle={toggleShopping}
        />
      </section>
      <div role="status" aria-live="polite" className="app-layout__sr-only">{reopenMessage}</div>
    </div>
  );
}
