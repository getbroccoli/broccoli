/** A mutation's payload and its error; `error` is `null` on success. */
export interface PayloadOutcome {
  payload: Record<string, unknown>;
  error: { __typename: string; message: string } | null;
}

/**
 * Reads a mutation's payload in the root or in a namespace. A root mutation selects
 * `error` directly under its operation. The namespace and operation may be aliased.
 */
export function payloadOf(data: unknown): PayloadOutcome {
  const operation = onlyValue(data);
  const payload = isObject(operation) && "error" in operation ? operation : onlyValue(operation);
  if (!isObject(payload)) {
    throw new Error("The mutation returned no payload.");
  }
  const { error } = payload;
  return { payload, error: isObject(error) ? (error as PayloadOutcome["error"]) : null };
}

function onlyValue(data: unknown): unknown {
  if (!isObject(data)) {
    return undefined;
  }
  return Object.entries(data).find(([key]) => key !== "__typename")?.[1];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
