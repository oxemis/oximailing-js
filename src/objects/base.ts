/**
 * Base of the objects built from the answers of the API.
 *
 * @module
 */

import { isRecord, type JsonObject } from "../internal/data.ts";

/**
 * Base of the objects built from the answers of the API.
 *
 * Mapping is tolerant: keys are matched without case, unknown keys are ignored, missing or null fields
 * keep their default value. The original data stays available with {@link ApiObject.getRawData}.
 * Objects are serializable with `JSON.stringify()` (their own properties, dates in ISO 8601).
 */
export abstract class ApiObject {
  readonly #raw: JsonObject;

  protected constructor(raw: unknown) {
    this.#raw = isRecord(raw) ? raw : {};
  }

  /**
   * Data received from the API, with its original keys (useful for fields added to the API after this
   * version of the library).
   */
  getRawData(): Record<string, unknown> {
    return this.#raw;
  }
}
