// Feature: designer-polish, Property 22: No script element
// **Validates: Requirements 6.5, 6.6, 6.8, 6.11**
import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { MessageText } from './MessageText';

afterEach(cleanup);

// Pieces that include markup, markers, bullets, line breaks and the word script.
const piece = fc.constantFrom(
  'a', 'b', 'word', ' ', '  ', '*', '**', '-', '- ', '* ', '\n', '\n\n', '<', '>', '/', '<script>', '</script>',
  'script', '<img src=x onerror=alert(1)>', '&lt;', '&amp;', '"', "'",
);
const messageArb = fc.array(piece, { maxLength: 30 }).map((parts) => parts.join(''));

/** Marker characters and whitespace are the only things the renderer may drop. */
const core = (s: string): string => s.replace(/[\s*-]/g, '');

describe('MessageText properties', () => {
  it('never creates a script, img, iframe or other element from the message text, and keeps its characters', () => {
    fc.assert(
      fc.property(messageArb, (message) => {
        const { container, unmount } = render(<MessageText text={message} />);
        try {
          expect(container.querySelector('script')).toBeNull();
          expect(container.querySelector('img')).toBeNull();
          expect(container.querySelector('iframe')).toBeNull();
          // Only the elements the component itself makes may appear.
          for (const el of Array.from(container.querySelectorAll('*'))) {
            expect(['P', 'UL', 'LI', 'STRONG', 'EM', 'BR']).toContain(el.tagName);
          }
          expect(core(container.textContent ?? '')).toBe(core(message));
        } finally {
          unmount();
        }
      }),
      { numRuns: 20 },
    );
  });

  it('shows <script> text exactly as written', () => {
    const { container } = render(<MessageText text="x <script>alert(1)</script> y" />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toBe('x <script>alert(1)</script> y');
  });
});
