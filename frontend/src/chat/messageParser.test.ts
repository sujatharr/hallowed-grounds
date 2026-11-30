// Feature: designer-polish. Unit tests for the chat message parser.
// **Validates: Requirements 6.1 to 6.4, 6.7**
import { describe, expect, it } from 'vitest';
import { parseMessage } from './messageParser';
import type { Block, Inline } from './messageParser';

const text = (t: string): Inline => ({ type: 'text', text: t });
const bold = (...children: Inline[]): Inline => ({ type: 'bold', children });
const italic = (...children: Inline[]): Inline => ({ type: 'italic', children });
const para = (...lines: Inline[][]): Block => ({ type: 'paragraph', lines });
const list = (...items: Inline[][]): Block => ({ type: 'list', items });

describe('parseMessage inline marks', () => {
  it('turns **text** into bold', () => {
    expect(parseMessage('**bold**')).toEqual([para([bold(text('bold'))])]);
  });

  it('turns *text* into italic', () => {
    expect(parseMessage('*soft*')).toEqual([para([italic(text('soft'))])]);
  });

  it('keeps the text around a mark', () => {
    expect(parseMessage('a **b** c')).toEqual([para([text('a '), bold(text('b')), text(' c')])]);
  });

  it('allows italic inside bold', () => {
    expect(parseMessage('a **b *c* d** e')).toEqual([
      para([text('a '), bold(text('b '), italic(text('c')), text(' d')), text(' e')]),
    ]);
  });

  it('handles several marks in one line', () => {
    expect(parseMessage('**a** and *b*')).toEqual([para([bold(text('a')), text(' and '), italic(text('b'))])]);
  });
});

describe('parseMessage lines and lists', () => {
  it('keeps a single line break inside one paragraph', () => {
    expect(parseMessage('one\ntwo')).toEqual([para([text('one')], [text('two')])]);
  });

  it('starts a new paragraph at a blank line', () => {
    expect(parseMessage('one\n\ntwo')).toEqual([para([text('one')]), para([text('two')])]);
  });

  it('reads "- " and "* " lines as one bullet list', () => {
    expect(parseMessage('- one\n* two\n- **three**')).toEqual([
      list([text('one')], [text('two')], [bold(text('three'))]),
    ]);
  });

  it('ends a list when a normal line follows, and a paragraph when a list follows', () => {
    expect(parseMessage('intro\n- a\n- b\noutro')).toEqual([
      para([text('intro')]),
      list([text('a')], [text('b')]),
      para([text('outro')]),
    ]);
  });

  it('reads a line starting with "* " as a list item, not as italic', () => {
    expect(parseMessage('* item')).toEqual([list([text('item')])]);
  });

  it('treats Windows line endings like newlines', () => {
    expect(parseMessage('a\r\nb')).toEqual([para([text('a')], [text('b')])]);
  });

  it('returns no blocks for an empty or blank message', () => {
    expect(parseMessage('')).toEqual([]);
    expect(parseMessage('\n\n')).toEqual([]);
  });
});

describe('parseMessage leaves unbalanced or odd markup as text', () => {
  it('an unclosed bold stays as written', () => {
    expect(parseMessage('**bold')).toEqual([para([text('**bold')])]);
  });

  it('a lone asterisk stays as written', () => {
    expect(parseMessage('2 * 3 = 6')).toEqual([para([text('2 * 3 = 6')])]);
    expect(parseMessage('*')).toEqual([para([text('*')])]);
  });

  it('asterisks with a space inside do not make italic', () => {
    expect(parseMessage('* not italic *')).toEqual([list([text('not italic *')])]);
    expect(parseMessage('a * b * c')).toEqual([para([text('a * b * c')])]);
  });

  it('does not throw on runs of asterisks', () => {
    for (const s of ['***', '****', '** **', '**a*', '*a**', '***a***', '* ', '-', '- ']) {
      expect(() => parseMessage(s)).not.toThrow();
    }
  });

  it('never turns HTML into anything but text', () => {
    expect(parseMessage('<b>x</b> <script>alert(1)</script>')).toEqual([
      para([text('<b>x</b> <script>alert(1)</script>')]),
    ]);
  });
});
