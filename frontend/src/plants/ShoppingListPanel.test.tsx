import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ShoppingListPanel } from './ShoppingListPanel';
import { buildNurseryLinkUrl } from './nurseryLink';

// Validates: Requirements 16.6, 16.7, 16.9, 18.3, 18.5

describe('ShoppingListPanel', () => {
  afterEach(cleanup);

  it('shows the empty message and still shows the Nursery_Link', () => {
    render(<ShoppingListPanel placements={[]} plants={{}} postcode="2000" />);
    expect(screen.getByText('No plants are placed yet.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Find nurseries near 2000' })).toBeTruthy();
  });

  it('renders rows with quantities', () => {
    render(
      <ShoppingListPanel
        placements={[{ plantId: 'lav' }, { plantId: 'lav' }]}
        plants={{ lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } }}
        postcode="2000"
      />,
    );
    expect(screen.getByText('Lavender')).toBeTruthy();
    expect(screen.getByText(/× 2/)).toBeTruthy();
  });

  it('link has the right text, target, rel and encoded URL', () => {
    const postcode = '3000 & x';
    render(<ShoppingListPanel placements={[]} plants={{}} postcode={postcode} />);
    const a = screen.getByRole('link', { name: `Find nurseries near ${postcode}` });
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
    expect(a.getAttribute('href')).toBe(buildNurseryLinkUrl(postcode));
    expect(a.getAttribute('href')).toContain(encodeURIComponent(postcode));
  });
});
