import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('../api/demoInfo', () => ({ getDemoInfo: vi.fn() }));

import { getDemoInfo } from '../api/demoInfo';
import { Header } from './Header';

const getDemoInfoMock = vi.mocked(getDemoInfo);

function renderHeader() {
  return render(
    <Header
      summaries={[]}
      selectedId={null}
      loading={false}
      error={null}
      onSelect={() => {}}
      onCreated={() => {}}
      design={null}
      onSetPets={async () => {}}
    />,
  );
}

describe('Header Draft_Notice', () => {
  afterEach(() => vi.clearAllMocks());

  it('shows "Drafts are kept for N hours" when demoSeed is true', async () => {
    getDemoInfoMock.mockResolvedValue({ demoSeed: true, draftMaxAgeHours: 24 } as never);
    renderHeader();
    expect(await screen.findByText('Drafts are kept for 24 hours')).toBeTruthy();
  });

  it('shows nothing when demoSeed is false', async () => {
    getDemoInfoMock.mockResolvedValue({ demoSeed: false, draftMaxAgeHours: 24 } as never);
    renderHeader();
    await waitFor(() => expect(getDemoInfoMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByText(/Drafts are kept for/)).toBeNull();
  });
});
