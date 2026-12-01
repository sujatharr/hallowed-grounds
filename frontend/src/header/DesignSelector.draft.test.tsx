import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DesignSelector } from './DesignSelector';
import type { DesignSummary } from '../api/types';

// Validates: Requirements 5.3, 5.7, 9.10

const original: DesignSummary = { id: 'a', name: 'My yard', postcode: '4000' };
const draft: DesignSummary = { id: 'b', name: 'Concept A', postcode: '4000', draftOf: 'a' };
const orphan: DesignSummary = { id: 'c', name: 'Lost draft', postcode: '4000', draftOf: 'gone' };

describe('DesignSelector draft labels', () => {
  it('shows "<name> (draft of <original name>)" for a Draft', () => {
    render(<DesignSelector summaries={[original, draft]} selectedId="b" onSelect={() => {}} />);
    expect(screen.getByRole('option', { name: 'Concept A (draft of My yard)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'My yard' })).toBeTruthy();
  });

  it('shows no suffix when the draft name already contains "draft"', () => {
    const named: DesignSummary = { ...draft, name: 'My yard - low maintenance draft' };
    render(<DesignSelector summaries={[original, named]} selectedId="b" onSelect={() => {}} />);
    expect(screen.getByRole('option', { name: 'My yard - low maintenance draft' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /\(draft of/ })).toBeNull();
  });

  it('keeps the suffix for a draft named "Patio idea"', () => {
    const named: DesignSummary = { ...draft, name: 'Patio idea' };
    render(<DesignSelector summaries={[original, named]} selectedId="b" onSelect={() => {}} />);
    expect(screen.getByRole('option', { name: 'Patio idea (draft of My yard)' })).toBeTruthy();
  });

  it('shows the Draft\'s own name when the original is not loaded', () => {
    render(<DesignSelector summaries={[orphan]} selectedId="c" onSelect={() => {}} />);
    expect(screen.getByRole('option', { name: 'Lost draft' })).toBeTruthy();
  });
});
