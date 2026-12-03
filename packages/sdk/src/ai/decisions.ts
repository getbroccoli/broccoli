export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

/** One multiple-choice question; `options` maps each option id to what it means. */
export interface Question {
  instructions: string;
  options: Record<string, string>;
}

export interface Answer {
  choice: string;
  confidence: number;
}

/** Per question, the answer, or null when its confidence is under the caller's minimum. */
export type Answers<Q extends Record<string, Question>> = { [Id in keyof Q]: Answer | null };

/** How one request is asked. */
export interface DecideOptions {
  /** Under this an answer is null; default `DEFAULT_MIN_CONFIDENCE`. */
  minConfidence?: number;
  /**
   * Top-level keys of `state` whose values leave as they are, for values that identify no one,
   * such as place names; everything else is masked.
   */
  unmaskedKeys?: readonly string[];
}

/**
 * Asks the model multiple-choice questions; the only way a request reaches it. Every
 * string in `state` leaves as a placeholder unless it cannot identify anyone or its key is
 * unmasked; keys, `instructions` and `options` are sent as they are and must never carry data.
 */
export interface Decisions {
  /** Asks every question about `state` in one request. Rejects with `DecisionsError`. */
  decide<Q extends Record<string, Question>>(
    state: JsonObject,
    questions: Q,
    options?: DecideOptions,
  ): Promise<Answers<Q>>;
}

/**
 * A failed request; a `retryable` one may succeed later unchanged. `providerMessage` is the
 * provider's own explanation, when it gave one, worded for the person who uploaded the file;
 * `reason` is its machine-readable cause, such as Broccoli AI's `free_period_over`.
 */
export class DecisionsError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly providerMessage: string | null = null,
    readonly reason: string | null = null,
  ) {
    super(message);
    this.name = "DecisionsError";
  }
}
