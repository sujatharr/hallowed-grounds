// Renders an assistant message as React elements. Text goes in as React children, which React
// escapes, so a message cannot add markup to the page. There is no raw-HTML path.
import { Fragment } from 'react';
import { parseMessage } from './messageParser';
import type { Inline } from './messageParser';

function renderInline(nodes: Inline[]) {
  return nodes.map((node, i) => {
    if (node.type === 'text') return <Fragment key={i}>{node.text}</Fragment>;
    if (node.type === 'bold') return <strong key={i}>{renderInline(node.children)}</strong>;
    return <em key={i}>{renderInline(node.children)}</em>;
  });
}

export interface MessageTextProps {
  text: string;
}

export function MessageText({ text }: MessageTextProps) {
  const blocks = parseMessage(text);
  return (
    <>
      {blocks.map((block, i) =>
        block.type === 'list' ? (
          <ul key={i} className="message-text__list">
            {block.items.map((item, j) => (
              <li key={j}>{renderInline(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={i} className="message-text__paragraph">
            {block.lines.map((line, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {renderInline(line)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </>
  );
}
