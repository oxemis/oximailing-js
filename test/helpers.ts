// Test helpers: a client whose requests go to a simulated fetch (no network).

import assert from "node:assert/strict";
import { OxiMailingClient, type ClientOptions } from "../src/index.ts";

type Queued = Response | Error;

/** A simulated API: queued answers, recorded requests. */
export class MockApi {
  readonly requests: Request[] = [];
  readonly #queue: Queued[] = [];

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    this.requests.push(request);
    const next = this.#queue.shift();
    if (next === undefined) throw new Error(`No answer queued for ${request.method} ${request.url}`);
    if (next instanceof Error) throw next;
    return next;
  };

  json(data: unknown, status = 200, headers: Record<string, string> = {}): this {
    this.#queue.push(new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } }));
    return this;
  }

  raw(body: BodyInit | null, status = 200, headers: Record<string, string> = {}): this {
    this.#queue.push(new Response(body, { status, headers }));
    return this;
  }

  /** The usual {"Code": 200, "Message": "OK"} answer. */
  ok(): this {
    return this.json({ Code: 200, Message: "OK" });
  }

  noContent(): this {
    this.#queue.push(new Response(null, { status: 204 }));
    return this;
  }

  error(error: Error): this {
    this.#queue.push(error);
    return this;
  }

  get last(): Request {
    const last = this.requests.at(-1);
    assert.ok(last, "No request was sent.");
    return last;
  }

  get pending(): number {
    return this.#queue.length;
  }
}

export function makeClient(options: ClientOptions = {}): { api: MockApi; client: OxiMailingClient } {
  const api = new MockApi();
  const client = new OxiMailingClient("login", "password", { maxRetries: 0, ...options, fetch: api.fetch });
  return { api, client };
}

/** Query parameters of a request. */
export function query(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams);
}

/** Form body (application/x-www-form-urlencoded) of a request. */
export async function form(request: Request): Promise<Record<string, string>> {
  return Object.fromEntries(new URLSearchParams(await request.clone().text()));
}

/** JSON body of a request. */
export async function jsonBody(request: Request): Promise<unknown> {
  return JSON.parse(await request.clone().text()) as unknown;
}

export function assertRoute(request: Request, method: string, path: string): void {
  assert.equal(request.method, method);
  assert.equal(new URL(request.url).pathname, path);
}

/** Runs a promise that must reject, and returns the error. */
export async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail("An error was expected.");
}
