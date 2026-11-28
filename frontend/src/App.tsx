import { useCallback, useEffect, useRef, useState } from 'react';
import { getDesign, getDesigns, setPets } from './api/client';
import { ApiError } from './api/errors';
import type { Design, DesignSummary } from './api/types';
import { ChatPanel } from './chat/ChatPanel';
import { Header } from './header/Header';
import { PlanView } from './plan/PlanView';
import { ShoppingListPanel } from './plants/ShoppingListPanel';
import { useCheckResult } from './plants/useCheckResult';
import { WarningsPanel } from './plants/WarningsPanel';
import './App.css';

function toApiError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError({ kind: 'network', message: 'The backend could not be reached.' });
}

function summaryOf(d: Design): DesignSummary {
  return { id: d.id, name: d.name, postcode: d.postcode };
}

export function App() {
  const [designSummaries, setDesignSummaries] = useState<DesignSummary[]>([]);
  const [currentDesign, setCurrentDesign] = useState<Design | null>(null);
  const [headerLoading, setHeaderLoading] = useState(false);
  const [headerError, setHeaderError] = useState<ApiError | null>(null);
  // Conversation_Counter, reported by ChatPanel; tags Check_Result requests.
  const [counter, setCounter] = useState(0);
  const check = useCheckResult(currentDesign, counter);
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
    const response = await setPets(target.id, next);
    if (designRef.current?.id !== response.id) return; // design switched while in flight: discard
    setCurrentDesign(response);
  }, []);

  return (
    <div className="app-layout">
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
        />
      </div>
      <main className="app-layout__plan">
        <PlanView design={currentDesign} checkResult={check.result} />
      </main>
      <aside className="app-layout__chat">
        <ChatPanel designId={currentDesign?.id ?? null} onDesignUpdated={handleDesignUpdated}
          onCounterChange={setCounter}
        />
      </aside>
      <section className="app-layout__plants" aria-label="Plants">
        <WarningsPanel result={check.result} loading={check.loading} error={check.error?.message ?? null} onRetry={check.retry} />
        <ShoppingListPanel
          placements={currentDesign?.plantPlacements ?? []}
          plants={check.result?.plants ?? {}}
          postcode={currentDesign?.postcode ?? ''}
        />
      </section>
    </div>
  );
}
