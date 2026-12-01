import { DEFAULT_MESSAGES, defaultHttpMessage } from './errors';

export const ITEM_NOT_FOUND_MESSAGE =
  'That item could not be found. The plan may be out of date, so try reloading the design.';

export const DOES_NOT_FIT_MESSAGE = 'The plants do not fit in rows. Nothing was moved.';

function isItemNotFound(backendText: string | null): boolean {
  if (backendText === null) return false;
  return /\bitem\b/i.test(backendText) && !/\bdesign\b/i.test(backendText);
}

/**
 * Pure mapping from an HTTP status and the backend's error text (or null) to a plain message.
 * 404 never shows the backend text, so raw ids and status tokens cannot leak. 400 appends the
 * backend text only when it adds information the Frontend phrase does not already contain.
 */
export function mapErrorMessage(status: number, backendText: string | null | undefined): string {
  const text = backendText != null && backendText.trim() !== '' ? backendText.trim() : null;
  switch (status) {
    case 400: {
      const base = DEFAULT_MESSAGES.bad_request;
      if (text === null) return base;
      const baseStem = base.replace(/\.$/, '').toLowerCase();
      if (text.toLowerCase().includes(baseStem)) return base;
      return `The request was not accepted: ${text}`;
    }
    case 401:
      return DEFAULT_MESSAGES.unauthorized;
    case 403:
      return text ?? DEFAULT_MESSAGES.forbidden;
    case 429:
      return text ?? DEFAULT_MESSAGES.rate_limited;
    case 404:
      return isItemNotFound(text) ? ITEM_NOT_FOUND_MESSAGE : DEFAULT_MESSAGES.not_found;
    case 409:
      // does_not_fit from the arrange route: the plants do not fit in rows and nothing changed.
      return text !== null && /does_not_fit/i.test(text) ? DOES_NOT_FIT_MESSAGE : defaultHttpMessage(status);
    case 502:
      return DEFAULT_MESSAGES.bad_gateway;
    case 503:
      return DEFAULT_MESSAGES.unavailable;
    default:
      return defaultHttpMessage(status);
  }
}
