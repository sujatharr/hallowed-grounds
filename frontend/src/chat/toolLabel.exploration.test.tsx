/**
 * designer-fit task 1 (bug condition exploration): every allowlisted tool has a plain label, and a
 * failed step shows its reason as literal text. MUST FAIL on unfixed code.
 *
 * The 21 names are a literal list. The backend test config.allowlist.exploration.test.ts holds the
 * same list, so the two stay in step with no cross-package import.
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.5, 2.6**
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResponse, ToolCallRecord } from '../api/types';

vi.mock('../api/client', () => ({ postChat: vi.fn(), getDesign: vi.fn(() => new Promise(() => {})) }));

import { postChat } from '../api/client';
import { ChatPanel } from './ChatPanel';
import { FALLBACK_TOOL_LABEL, toolLabel } from './toolLabel';

const ALLOWLIST = [
  'get_design',
  'add_bed',
  'add_structure',
  'remove_item',
  'suggest_plants',
  'place_plant',
  'check_design',
  'set_pets',
  'arrange_bed',
  'add_tree',
  'set_bed_edging',
  'add_area',
  'add_window',
  'set_louvres',
  'set_keep',
  'set_brief',
  'get_sun_map',
  'list_styles',
  'create_draft',
  'apply_layout',
  'find_spot',
];

const postChatMock = vi.mocked(postChat);

beforeEach(() => {
  postChatMock.mockReset();
});

describe('tool labels', () => {
  it('lists 21 tool names', () => {
    expect(new Set(ALLOWLIST).size).toBe(21);
  });

  it.each(ALLOWLIST)('%s has a label other than the fallback', (name) => {
    expect(toolLabel(name)).not.toBe(FALLBACK_TOOL_LABEL);
    expect(toolLabel(name).length).toBeGreaterThan(0);
  });
});

describe('failed step reason', () => {
  it('shows the reason as literal text, with no HTML parsed', async () => {
    let resolve!: (r: ChatResponse) => void;
    postChatMock.mockReturnValueOnce(
      new Promise<ChatResponse>((res) => {
        resolve = res;
      }),
    );
    const { container } = render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'go' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    const failed = { name: 'apply_layout', arguments: {}, status: 'error', reason: '<b>x</b>' } as unknown as ToolCallRecord;
    await act(async () => resolve({ reply: 'done', toolCalls: [failed], design: null }));

    fireEvent.click(screen.getByRole('button', { name: /1 step/ }));
    const item = screen.getByRole('listitem');
    expect(item.textContent).toContain('<b>x</b>');
    expect(container.querySelector('.chat-steps__list b')).toBeNull();
  });
});
