export type ApiErrorKind =
  | { kind: 'bad_request'; message: string } // 400
  | { kind: 'not_found'; message: string } // 404
  | { kind: 'bad_gateway'; message: string } // 502
  | { kind: 'unavailable'; message: string } // 503
  | { kind: 'unauthorized'; message: string } // 401
  | { kind: 'forbidden'; message: string } // 403
  | { kind: 'rate_limited'; message: string; retryAfterSeconds?: number } // 429
  | { kind: 'http_error'; status: number; message: string } // other non-2xx
  | { kind: 'network'; message: string } // fetch threw / offline
  | { kind: 'unreadable'; message: string }; // 2xx with invalid JSON body

export class ApiError extends Error {
  readonly info: ApiErrorKind;

  constructor(info: ApiErrorKind) {
    super(info.message);
    this.name = 'ApiError';
    this.info = info;
  }
}

/** Default messages, used when the body has no readable `error` string. */
export const DEFAULT_MESSAGES = {
  bad_request: 'The request was not accepted.',
  not_found: 'The design was not found.',
  bad_gateway: 'The groundskeeper or the design service failed. You can try again.',
  unavailable: 'The design service is unavailable. Try again later.',
  unauthorized: 'Enter the access code to chat or edit',
  forbidden: 'This is a demo design; make a draft to change it',
  rate_limited: 'Too many requests. Try again later.',
  network: 'The backend could not be reached.',
  unreadable: 'The backend returned an unreadable reply.',
} as const;

export function defaultHttpMessage(status: number): string {
  return `The server returned an unexpected error (status ${status}).`;
}
