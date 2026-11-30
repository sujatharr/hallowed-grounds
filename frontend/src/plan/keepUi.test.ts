// Feature: designer-polish (task 23). Property 31 as example tests: a kept item cannot be removed from the panel.
import { describe, expect, it } from 'vitest';
import { keepUi, keptRemoveMessage } from './keepUi';

describe('keepUi', () => {
  it('treats keep true as kept and blocks removal', () => {
    expect(keepUi({ keep: true })).toEqual({ kept: true, removeBlocked: true });
  });

  it.each([{ keep: false }, {}, null, undefined])('does not block removal for %j', (item) => {
    expect(keepUi(item)).toEqual({ kept: false, removeBlocked: false });
  });

  it('names the item and the way out in the message', () => {
    expect(keptRemoveMessage('Pool')).toBe('Pool is kept, so it cannot be removed. Stop keeping it first.');
  });
});
