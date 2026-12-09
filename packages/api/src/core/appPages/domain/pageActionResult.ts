const MAX_RESULT_KEYS = 20;
const MAX_RESULT_TEXT = 200;

/** Why a page action's result cannot reach the page; null when it can. */
export function pageActionResultProblem(result: unknown): string | null {
  if (result === undefined) return null;
  if (typeof result !== "object" || result === null || Array.isArray(result))
    return "is not an object";
  if (Object.getPrototypeOf(result) !== Object.prototype) return "is not a plain object";
  const entries = Object.entries(result);
  if (entries.length > MAX_RESULT_KEYS) return `has more than ${MAX_RESULT_KEYS} keys`;
  const bad = entries.find(([, value]) => !isResultValue(value));
  return bad
    ? `has value ${bad[0]} that is no text of at most ${MAX_RESULT_TEXT} characters, number, boolean or null`
    : null;
}

function isResultValue(value: unknown): boolean {
  if (typeof value === "string") return value.length <= MAX_RESULT_TEXT;
  return (
    value === null ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}
