/**
 * The only error thrown by the library for a failed call.
 *
 * @module
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Machine-readable reasons of the errors ({@link OxiMailingError.reason}): those given by the API, and those of
 * the errors detected by the library (code 666).
 */
export const ErrorReason = {
  /** Error detected by the library: an argument is invalid (code 666). */
  INVALID_ARGUMENT: "INVALID_ARGUMENT",
  /** Error detected by the library: the answer of the API is not what was expected (code 666). */
  INVALID_RESPONSE: "INVALID_RESPONSE",
  /** POST /send refused the sending: too many recipients are invalid or filtered (HTTP 406). */
  DATA_QUALITY: "DATA_QUALITY",
  /** POST /send refused the sending: merge fields of the message are missing in the MetaData of recipients (HTTP 400). */
  UNKNOWN_MERGE_FIELDS: "UNKNOWN_MERGE_FIELDS",
} as const;

/** One of the {@link ErrorReason} values. */
export type ErrorReason = (typeof ErrorReason)[keyof typeof ErrorReason];

/** Options of the {@link OxiMailingError} constructor. */
export interface OxiMailingErrorOptions {
  /** HTTP status, 0 for a network error, 666 for an error detected by the library (default 666). */
  code?: number | undefined;
  /** HTTP status of the answer (null when no answer was received). */
  httpStatus?: number | null | undefined;
  /** Machine-readable reason of the error. */
  reason?: string | null | undefined;
  /** Details given with the error. */
  details?: unknown | undefined;
  /** Raw body of the answer. */
  responseBody?: string | null | undefined;
  /** True when no answer was received from the API. */
  isNetworkError?: boolean | undefined;
  /** Original error (network errors). */
  cause?: unknown | undefined;
}

/**
 * The only error thrown by the library for a failed call.
 *
 * - For an error returned by the API, `code` and `httpStatus` hold the HTTP status (400, 401, 403, 404,
 *   406, 413, 429, 500...) and `message` the message of the API. Some errors carry a machine-readable
 *   `reason` and `details`, for example {@link ErrorReason.DATA_QUALITY} or
 *   {@link ErrorReason.UNKNOWN_MERGE_FIELDS} on POST /send.
 * - For a network error (DNS, timeout, connection refused), `code` is 0, `httpStatus` is null,
 *   `isNetworkError` is true and `cause` holds the original error.
 * - For an error detected by the library itself (answer that is not valid JSON, invalid argument such as
 *   statistics without sending IDs nor dates, message with both recipients and a list...), `code` is
 *   {@link OxiMailingError.CODE_LIBRARY} (666) and `httpStatus` is null (or the status of the answer that
 *   could not be decoded).
 *
 * Only an unknown or invalid option of the client throws a standard `TypeError`.
 */
export class OxiMailingError extends Error {
  /** POST /send refused the sending because too many recipients are invalid or filtered (HTTP 406). */
  static readonly REASON_DATA_QUALITY: "DATA_QUALITY" = ErrorReason.DATA_QUALITY;
  /** POST /send refused the sending: merge fields are missing in the MetaData of recipients (HTTP 400). */
  static readonly REASON_UNKNOWN_MERGE_FIELDS: "UNKNOWN_MERGE_FIELDS" = ErrorReason.UNKNOWN_MERGE_FIELDS;
  /** Error detected by the library: an argument is invalid (code 666). */
  static readonly REASON_INVALID_ARGUMENT: "INVALID_ARGUMENT" = ErrorReason.INVALID_ARGUMENT;
  /** Error detected by the library: the answer of the API is not what was expected (code 666). */
  static readonly REASON_INVALID_RESPONSE: "INVALID_RESPONSE" = ErrorReason.INVALID_RESPONSE;
  /** Code of the errors detected by the library (invalid argument, answer that is not valid JSON...). */
  static readonly CODE_LIBRARY: 666 = 666;

  /** HTTP status of an API error; 0 for a network error; 666 for an error detected by the library. */
  readonly code: number;
  /** HTTP status of the answer, or null when no answer was received. */
  readonly httpStatus: number | null;
  /**
   * Machine-readable reason of the error: the Reason of the API when it gives one (see {@link ErrorReason};
   * 401 errors may also carry one, for example "TOKEN_INVALID"); "INVALID_ARGUMENT" or "INVALID_RESPONSE"
   * for an error detected by the library (code 666); null otherwise (HTTP error without Reason, HTTP 429
   * after the retries, network error).
   */
  readonly reason: string | null;
  /**
   * Details given by the API with the error, decoded from JSON (null if none).
   * - {@link ErrorReason.UNKNOWN_MERGE_FIELDS}: list of `{ Field: string, MissingFor: number }`;
   * - {@link ErrorReason.DATA_QUALITY}: summary of the rejected addresses.
   */
  readonly details: unknown;
  /** Raw body of the answer, or null when no answer was received. */
  readonly responseBody: string | null;
  /** True if no answer was received from the API (DNS error, timeout, connection refused...). */
  readonly isNetworkError: boolean;

  constructor(message: string, options: OxiMailingErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "OxiMailingError";
    this.code = options.code ?? OxiMailingError.CODE_LIBRARY;
    this.httpStatus = options.httpStatus ?? null;
    this.reason = options.reason ?? null;
    this.details = options.details ?? null;
    this.responseBody = options.responseBody ?? null;
    this.isNetworkError = options.isNetworkError ?? false;
  }

  /**
   * Builds the error from an error answer of the API (`{Code, Message, Reason?, Details?}`, keys
   * compared without case).
   *
   * @internal
   */
  static fromResponse(httpStatus: number, body: string, statusText = ""): OxiMailingError {
    let message = "";
    let reason: string | null = null;
    let details: unknown = null;
    let json: unknown = null;
    try {
      json = JSON.parse(body) as unknown;
    } catch {
      json = null;
    }
    if (isRecord(json)) {
      for (const [key, value] of Object.entries(json)) {
        switch (key.toLowerCase()) {
          case "message":
            message = typeof value === "string" || typeof value === "number" ? String(value) : "";
            break;
          case "reason":
            reason = typeof value === "string" || typeof value === "number" ? String(value) : null;
            break;
          case "details":
            details = value;
            break;
        }
      }
    }
    if (message === "") {
      message = statusText !== "" ? statusText : `HTTP error ${httpStatus}`;
    }
    return new OxiMailingError(message, { code: httpStatus, httpStatus, reason, details, responseBody: body });
  }

  /**
   * Builds an error detected by the library (code 666).
   *
   * @internal
   */
  static library(message: string, reason: ErrorReason = ErrorReason.INVALID_ARGUMENT, cause?: unknown): OxiMailingError {
    return new OxiMailingError(message, { code: OxiMailingError.CODE_LIBRARY, reason, cause });
  }

  /**
   * Builds the error of a request that got no answer.
   *
   * @internal
   */
  static network(cause: unknown): OxiMailingError {
    const detail = cause instanceof Error ? cause.message : String(cause);
    return new OxiMailingError(`Network error calling the OxiMailing API: ${detail}`, {
      code: 0,
      isNetworkError: true,
      cause,
    });
  }
}
