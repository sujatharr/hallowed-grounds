export const MAX_ERROR_LENGTH = 500;

export interface ErrorBody {
  error: string;
}

/** Builds a `{ error }` body, truncating the message to 500 characters. */
export function toErrorBody(message: string): ErrorBody {
  return { error: message.length > MAX_ERROR_LENGTH ? message.slice(0, MAX_ERROR_LENGTH) : message };
}
