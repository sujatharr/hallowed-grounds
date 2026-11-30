// Feature: designer-polish, Property 22: No script element (example tests)
// **Validates: Requirements 6.1 to 6.6, 6.9, 6.10, 6.13**
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ChatResponse } from '../api/types';

vi.mock('../api/client', () => ({ postChat: vi.fn(), getDesign: vi.fn(() => new Promise(() => {})) }));

import { act, fireEvent, screen } from '@testing-library/react';
import { postChat } from '../api/client';
import { ChatPanel } from './ChatPanel';
import { MessageText } from './MessageText';

describe('MessageText', () => {
  it('renders bold and italic as strong and em', () => {
    const { container } = render(<MessageText text="a **bold** and *soft* word" />);
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.querySelector('em')?.textContent).toBe('soft');
    expect(container.textContent).toBe('a bold and soft word');
  });

  it('renders bullets as a list', () => {
    const { container } = render(<MessageText text={'Here is a layout:\n- **Patio:** by the bedroom\n- Herbs'} />);
    const items = container.querySelectorAll('ul > li');
    expect(items).toHaveLength(2);
    expect(items[0]?.querySelector('strong')?.textContent).toBe('Patio:');
    expect(items[1]?.textContent).toBe('Herbs');
    expect(container.querySelector('p')?.textContent).toBe('Here is a layout:');
  });

  it('renders a line break as br and a blank line as a new paragraph', () => {
    const { container } = render(<MessageText text={'one\ntwo\n\nthree'} />);
    const paragraphs = container.querySelectorAll('p');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.querySelectorAll('br')).toHaveLength(1);
    expect(paragraphs[0]?.textContent).toBe('onetwo');
    expect(paragraphs[1]?.textContent).toBe('three');
  });

  it('shows a message containing <script> as plain text, with no script element', () => {
    const { container } = render(<MessageText text="hi <script>alert(1)</script> there" />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.textContent).toBe('hi <script>alert(1)</script> there');
  });

  it('shows other raw HTML as text too', () => {
    const { container } = render(<MessageText text={'<img src=x onerror=alert(1)> **ok**'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('<img src=x onerror=alert(1)> ok');
    expect(container.querySelector('strong')?.textContent).toBe('ok');
  });

  it('shows unbalanced markup as written and does not throw', () => {
    const { container } = render(<MessageText text="**not closed and * lone" />);
    expect(container.textContent).toBe('**not closed and * lone');
  });
});

describe('message source files', () => {
  it('use no raw-HTML escape hatch', () => {
    for (const file of ['MessageText.tsx', 'messageParser.ts']) {
      const source = readFileSync(resolve(__dirname, file), 'utf8');
      expect(source, file).not.toContain('dangerouslySetInnerHTML');
      expect(source, file).not.toContain('innerHTML');
    }
  });
});

describe('ChatPanel renders messages with MessageText', () => {
  const postChatMock = vi.mocked(postChat);

  async function send(reply: string, userText: string) {
    let resolve!: (r: ChatResponse) => void;
    postChatMock.mockReturnValueOnce(new Promise<ChatResponse>((res) => (resolve = res)));
    render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: userText } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(async () => resolve({ reply, toolCalls: [], design: null }));
  }

  it('formats assistant messages', async () => {
    await send('Here is a **plan**:\n- one\n- two', 'hi');
    const assistant = screen.getByTestId('message-assistant');
    expect(assistant.querySelector('strong')?.textContent).toBe('plan');
    expect(assistant.querySelectorAll('li')).toHaveLength(2);
  });

  it('keeps user messages as plain text, with asterisks as typed', async () => {
    await send('ok', 'make it **big**');
    const user = screen.getByTestId('message-user');
    expect(user.querySelector('strong')).toBeNull();
    expect(user.textContent).toContain('make it **big**');
  });

  it('shows a <script> reply as text', async () => {
    await send('<script>alert(1)</script>', 'hi');
    const assistant = screen.getByTestId('message-assistant');
    expect(assistant.querySelector('script')).toBeNull();
    expect(assistant.textContent).toContain('<script>alert(1)</script>');
  });
});
