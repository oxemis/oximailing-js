/**
 * HTTP transport shared by every component of a client: authentication, User-Agent, timeout,
 * retries on HTTP 429 and conversion of every failure into {@link OxiMailingError}.
 *
 * Built on `fetch` only.
 *
 * @internal
 * @module
 */

import { ErrorReason, OxiMailingError } from "../errors.ts";
import { DEFAULT_BASE_URL, VERSION } from "../version.ts";
import { utf8ToBase64 } from "./encoding.ts";

/** A function compatible with the standard `fetch`. */
export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Options of the client (third parameter of the {@link OxiMailingClient} constructor). */
export interface ClientOptions {
  /** URL of the API (default "https://api.oximailing.com"). */
  baseUrl?: string | undefined;
  /** Maximum duration of a request, in milliseconds (default 30000; 0 = no limit). */
  timeout?: number | undefined;
  /**
   * Retries when the API answers HTTP 429 "too many requests" (default 3), waiting for the delay given by
   * the Retry-After header. The API accepts 10 requests per second and per IP address.
   */
  maxRetries?: number | undefined;
  /** Text appended to the User-Agent header (your application name and version). */
  userAgent?: string | undefined;
  /** Function compatible with `fetch`, used for every request (tests, proxies, logging). Default: the global `fetch`. */
  fetch?: FetchLike | undefined;
}

/** A query or form value: null and undefined are dropped, booleans become "1" / "0". */
export type ParameterValue = string | number | boolean | null | undefined;

/** Query or form parameters. */
export type Parameters = Record<string, ParameterValue>;

/** @internal */
export interface RequestOptions {
  query?: Parameters;
  /** Body sent as JSON (Content-Type: application/json). A string is sent as is. */
  json?: unknown;
  /** Body sent as application/x-www-form-urlencoded. */
  form?: Parameters;
  /** Body sent as multipart/form-data. */
  multipart?: FormData;
  /** Accept header (default application/json). */
  accept?: string;
}

const DEFAULT_TIMEOUT = 30_000;
const DEFAULT_MAX_RETRIES = 3;
/** Longest wait honoured for a Retry-After header, in seconds. */
const MAX_RETRY_DELAY = 30;
const KNOWN_OPTIONS = ["baseUrl", "timeout", "maxRetries", "userAgent", "fetch"];

/** Drops null / undefined values and converts booleans to "1" / "0". */
export function normalizeParameters(parameters: Parameters): [string, string][] {
  const result: [string, string][] = [];
  for (const [name, value] of Object.entries(parameters)) {
    if (value === null || value === undefined) continue;
    result.push([name, typeof value === "boolean" ? (value ? "1" : "0") : String(value)]);
  }
  return result;
}

/** Runtime, for the User-Agent: navigator.userAgent ("Node.js/22", "Deno/2.9.8", "Bun/1.2.0", "Cloudflare-Workers"), else "JavaScript". */
function environment(): string {
  const nav = (globalThis as { navigator?: { userAgent?: unknown } }).navigator;
  const value = typeof nav?.userAgent === "string" ? nav.userAgent.trim() : "";
  return value !== "" ? value : "JavaScript";
}

function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

/** @internal */
export class Transport {
  readonly baseUrl: string;
  readonly userAgent: string;
  readonly #authorization: string;
  readonly #fetch: FetchLike;
  readonly #timeout: number;
  readonly #maxRetries: number;

  constructor(login: string, password: string, options: ClientOptions = {}) {
    if (typeof options !== "object" || options === null) {
      throw new TypeError("The options of the client must be an object.");
    }
    for (const name of Object.keys(options)) {
      if (!KNOWN_OPTIONS.includes(name)) {
        throw new TypeError(`Unknown option '${name}' (expected: ${KNOWN_OPTIONS.join(", ")}).`);
      }
    }

    const baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    if (typeof baseUrl !== "string" || baseUrl.trim() === "") {
      throw new TypeError("Option 'baseUrl' must be a non-empty string.");
    }
    this.baseUrl = baseUrl.trim().replace(/\/+$/, "");

    const timeout = options.timeout ?? DEFAULT_TIMEOUT;
    if (typeof timeout !== "number" || !Number.isFinite(timeout) || timeout < 0) {
      throw new TypeError("Option 'timeout' must be a number of milliseconds (0 = no limit).");
    }
    this.#timeout = timeout;

    const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    if (!Number.isInteger(maxRetries) || maxRetries < 0) {
      throw new TypeError("Option 'maxRetries' must be a positive integer or 0.");
    }
    this.#maxRetries = maxRetries;

    const suffix = options.userAgent ?? "";
    if (typeof suffix !== "string") {
      throw new TypeError("Option 'userAgent' must be a string.");
    }
    this.userAgent = `oximailing-js/${VERSION} (${environment()})${suffix.trim() !== "" ? ` ${suffix.trim()}` : ""}`;

    if (options.fetch !== undefined && typeof options.fetch !== "function") {
      throw new TypeError("Option 'fetch' must be a function compatible with fetch.");
    }
    const custom = options.fetch;
    // The global fetch is looked up at call time and called as a plain function.
    this.#fetch = custom ?? ((input, init) => globalThis.fetch(input, init));

    this.#authorization = `Basic ${utf8ToBase64(`${login}:${password}`)}`;
  }

  /**
   * Sends a request and returns the successful answer (2xx), body not read.
   *
   * @throws {OxiMailingError} for an error answer or a network error
   */
  async request(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
    const url = new URL(this.baseUrl + path);
    for (const [name, value] of normalizeParameters(options.query ?? {})) {
      url.searchParams.append(name, value);
    }

    const headers: Record<string, string> = {
      Accept: options.accept ?? "application/json",
      Authorization: this.#authorization,
      "User-Agent": this.userAgent,
    };
    let body: string | URLSearchParams | FormData | undefined;
    if (options.json !== undefined) {
      body = typeof options.json === "string" ? options.json : encodeJson(options.json);
      headers["Content-Type"] = "application/json";
    } else if (options.form !== undefined) {
      body = new URLSearchParams(normalizeParameters(options.form));
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    } else if (options.multipart !== undefined) {
      // fetch sets the Content-Type with its boundary.
      body = options.multipart;
    }

    const fetchFn = this.#fetch;
    for (let attempt = 0; ; attempt++) {
      const init: RequestInit = { method, headers };
      if (body !== undefined) init.body = body;
      if (this.#timeout > 0) init.signal = AbortSignal.timeout(this.#timeout);

      let response: Response;
      try {
        response = await fetchFn(url.toString(), init);
      } catch (error) {
        throw OxiMailingError.network(error);
      }

      if (response.status === 429 && attempt < this.#maxRetries) {
        await discard(response);
        await sleep(retryDelay(response, attempt + 1));
        continue;
      }

      if (response.status < 200 || response.status > 299) {
        let text = "";
        try {
          text = await response.text();
        } catch {
          text = "";
        }
        throw OxiMailingError.fromResponse(response.status, text, response.statusText);
      }
      return response;
    }
  }

  /**
   * Sends a request and decodes its JSON answer. A 204 or an empty body gives null; a valid but
   * "empty" JSON value ([], 0, false) is returned as is.
   *
   * @throws {OxiMailingError} also when the answer is not valid JSON (code 666)
   */
  async json(method: string, path: string, options: RequestOptions = {}): Promise<unknown> {
    const response = await this.request(method, path, options);
    return await decodeJson(response);
  }

  /**
   * Sends a request and returns its answer with its headers, JSON decoded.
   *
   * @throws {OxiMailingError}
   */
  async jsonWithHeaders(method: string, path: string, options: RequestOptions = {}): Promise<{ json: unknown; headers: Headers }> {
    const response = await this.request(method, path, options);
    return { json: await decodeJson(response), headers: response.headers };
  }

  /**
   * Sends a request and returns its raw body (file downloads).
   *
   * @throws {OxiMailingError}
   */
  async bytes(method: string, path: string, options: RequestOptions = {}): Promise<Uint8Array> {
    const response = await this.request(method, path, { accept: "*/*", ...options });
    try {
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      throw OxiMailingError.network(error);
    }
  }
}

/** Encodes a payload as JSON. */
export function encodeJson(payload: unknown): string {
  try {
    return JSON.stringify(payload);
  } catch (error) {
    if (error instanceof OxiMailingError) throw error;
    throw OxiMailingError.library(`Unable to encode the request as JSON: ${error instanceof Error ? error.message : String(error)}`, ErrorReason.INVALID_ARGUMENT, error);
  }
}

async function decodeJson(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    throw OxiMailingError.network(error);
  }
  if (response.status === 204 || text.trim() === "") return null;
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new OxiMailingError(`Invalid JSON answer from API : ${text}`, {
      code: OxiMailingError.CODE_LIBRARY,
      reason: ErrorReason.INVALID_RESPONSE,
      httpStatus: response.status,
      responseBody: text,
      cause: error,
    });
  }
}

async function discard(response: Response): Promise<void> {
  try {
    await response.arrayBuffer();
  } catch {
    // Nothing to do: the answer is dropped.
  }
}

/** Delay before a retry, in seconds: Retry-After (seconds or HTTP date), else the attempt number. */
function retryDelay(response: Response, attempt: number): number {
  let delay = attempt;
  const header = (response.headers.get("Retry-After") ?? "").trim();
  if (header !== "") {
    if (/^\d+(\.\d+)?$/.test(header)) {
      delay = Math.ceil(Number(header));
    } else {
      const date = Date.parse(header);
      if (!Number.isNaN(date)) delay = Math.ceil((date - Date.now()) / 1000);
    }
  }
  return Math.max(0, Math.min(MAX_RETRY_DELAY, delay));
}
