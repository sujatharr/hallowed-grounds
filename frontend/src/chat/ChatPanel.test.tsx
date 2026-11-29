import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResponse, ToolCallRecord } from '../api/types';

vi.mock('../api/client', () => ({ postChat: vi.fn(), getDesign: vi.fn(() => new Promise(() => {})) }));

import { postChat } from '../api/client';
import { ChatPanel } from './ChatPanel';

const postChatMock = vi.mocked(postChat);

function deferNextCall() {
  let resolve!: (r: ChatResponse) => void;
  const promise = new Promise<ChatResponse>((res) => {
    resolve = res;
  });
  postChatMock.mockReturnValueOnce(promise);
  return resolve;
}

beforeEach(() => {
  postChatMock.mockReset();
});

describe('ChatPanel', () => {
  it('renders messages in order and shows the thinking indicator while pending', async () => {
    const resolve = deferNextCall();
    render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);

    expect(screen.queryByTestId('thinking')).toBeNull();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByTestId('thinking')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);

    await act(async () => resolve({ reply: 'hi there', toolCalls: [], design: null }));

    expect(screen.queryByTestId('thinking')).toBeNull();
    const ids = screen
      .getAllByTestId(/^message-/)
      .map((el) => [el.getAttribute('data-testid'), el.textContent]);
    expect(ids).toHaveLength(2);
    expect(ids[0][0]).toBe('message-user');
    expect(ids[0][1]).toContain('hello');
    expect(ids[1][0]).toBe('message-assistant');
    expect(ids[1][1]).toContain('hi there');
  });

  // Bug condition exploration (empty-chat-reply, Bug 2). Must fail on unfixed code.
  // **Validates: Requirements 1.5, 2.5**
  it('never renders an empty assistant bubble for a blank reply; shows fallback text plus steps', async () => {
    const resolve = deferNextCall();
    const { container } = render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'add a path' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(async () =>
      resolve({
        reply: '',
        toolCalls: [{ name: 'add_structure', arguments: {}, status: 'ok' }],
        design: null,
      }),
    );
    const bubble = screen.getByTestId('message-assistant');
    const text = bubble.querySelector('.chat-panel__text');
    expect(text?.textContent?.trim().length ?? 0).toBeGreaterThan(0);
    expect(within(bubble).queryAllByRole('button', { name: /steps?/ }).length).toBeGreaterThan(0);
    expect(container).toBeTruthy();
  });

  describe('tool steps (Requirement 28)', () => {
    const ok = (name: string): ToolCallRecord => ({ name, arguments: {}, status: 'ok' });
    const bad = (name: string): ToolCallRecord => ({ name, arguments: {}, status: 'error' });

    async function sendWith(toolCalls: ToolCallRecord[], text = 'go') {
      const resolve = deferNextCall();
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await act(async () => resolve({ reply: `reply to ${text}`, toolCalls, design: null }));
    }

    function summaries() {
      return screen.queryAllByRole('button', { name: /steps?/ });
    }

    it('shows no summary or list for a reply with zero steps', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([]);

      expect(screen.getByTestId('message-assistant')).toBeTruthy();
      expect(summaries()).toHaveLength(0);
      expect(screen.queryByRole('list')).toBeNull();
    });

    it('reads "1 step" for one step and "N steps" for more, one summary per reply', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed')], 'one');
      await sendWith([ok('add_bed'), ok('place_plant'), ok('check_design')], 'three');

      const found = summaries();
      expect(found).toHaveLength(2);
      expect(found[0].textContent).toContain('1 step');
      expect(found[0].textContent).not.toContain('1 steps');
      expect(found[1].textContent).toContain('3 steps');
      const replies = screen.getAllByTestId('message-assistant');
      expect(within(replies[0]).getAllByRole('button')).toHaveLength(1);
      expect(within(replies[1]).getAllByRole('button')).toHaveLength(1);
    });

    it('is collapsed by default and toggles aria-expanded with click', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed'), ok('set_pets')]);

      const toggle = screen.getByRole('button', { name: /2 steps/ });
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.textContent).toContain('▸');
      expect(screen.queryByRole('list')).toBeNull();

      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(toggle.textContent).toContain('▾');
      const items = screen.getAllByRole('listitem');
      expect(items.map((li) => li.textContent)).toEqual([
        expect.stringContaining('Added a bed'),
        expect.stringContaining('Updated the pets'),
      ]);

      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('list')).toBeNull();
    });

    it('is a native button so Enter and Space activate it', async () => {
      // jsdom does not turn Enter or Space into a click, so assert what gives the browser that
      // behaviour: a focusable native <button type="button"> with no custom key handling.
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed')]);

      const toggle = screen.getByRole('button', { name: /1 step/ });
      expect(toggle.tagName).toBe('BUTTON');
      expect(toggle.getAttribute('type')).toBe('button');
      expect(toggle).toHaveProperty('disabled', false);
      expect(toggle.getAttribute('tabindex')).toBeNull();
      toggle.focus();
      expect(document.activeElement).toBe(toggle);
    });

    it('keeps each summary independent of the others', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed')], 'first');
      await sendWith([ok('add_bed'), ok('set_pets')], 'second');

      const [first, second] = summaries();
      fireEvent.click(second);
      expect(second.getAttribute('aria-expanded')).toBe('true');
      expect(first.getAttribute('aria-expanded')).toBe('false');
      expect(screen.getAllByRole('listitem')).toHaveLength(2);
    });

    it('marks the summary failed, with hidden text, only when the last step failed', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed'), bad('remove_item')], 'lastBad');
      await sendWith([bad('remove_item'), ok('add_bed')], 'lastOk');

      const [lastBad, lastOk] = summaries();
      expect(lastBad.className).toContain('chat-steps__toggle--failed');
      expect(lastBad.textContent).toContain('last step failed');
      expect(lastOk.className).not.toContain('chat-steps__toggle--failed');
      expect(lastOk.textContent).not.toContain('last step failed');

      fireEvent.click(lastBad);
      expect(lastBad.className).toContain('chat-steps__toggle--failed');
    });

    it('lists errors in the expanded list with the ✗ mark, "failed" text and no "(error)"', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed'), bad('remove_item')]);

      fireEvent.click(screen.getByRole('button', { name: /2 steps/ }));
      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(2);
      expect(items[0].textContent).toContain('✓');
      expect(items[0].textContent).toContain('succeeded');
      expect(items[1].textContent).toContain('✗');
      expect(items[1].textContent).toContain('Removed an item');
      expect(items[1].textContent).toContain('failed');
      expect(items[0].className).not.toBe(items[1].className);
      expect(items[1].querySelector('[aria-hidden="true"]')?.textContent).toBe('✗');
      expect(screen.getByTestId('message-assistant').textContent).not.toMatch(/\((ok|error)\)/);
    });

    it('keeps the summary of earlier replies after a new message', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('add_bed'), bad('remove_item')], 'first');
      fireEvent.click(screen.getByRole('button', { name: /2 steps/ }));

      await sendWith([], 'second');

      const remaining = summaries();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].textContent).toContain('2 steps');
      expect(remaining[0].textContent).toContain('last step failed');
      expect(remaining[0].getAttribute('aria-expanded')).toBe('true');
    });

    it('uses the fallback label for an unknown tool', async () => {
      render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
      await sendWith([ok('mystery_tool')]);

      fireEvent.click(screen.getByRole('button', { name: /1 step/ }));
      const item = screen.getByRole('listitem');
      expect(item.textContent).toContain('Used a tool');
      expect(item.textContent).not.toContain('mystery_tool');
    });
  });

  it('disables the input and button when there is no Design', () => {
    render(<ChatPanel designId={null} onDesignUpdated={vi.fn()} />);
    expect(screen.getByLabelText('Message')).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
  });
});

