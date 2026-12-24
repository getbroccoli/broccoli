import { moneyValueOf } from "./moneyValue";
import type { FormValue } from "./RecordFormField";

/** The fields whose draft value differs from where the form started; a list differs by members or their order. */
export function changedFieldsOf(
  start: Readonly<Record<string, FormValue>>,
  draft: Readonly<Record<string, FormValue>>,
): readonly string[] {
  return Object.keys({ ...start, ...draft }).filter(
    (name) => !sameValue(start[name] ?? null, draft[name] ?? null),
  );
}

function sameValue(a: FormValue, b: FormValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((member, index) => member === b[index]);
  }
  const left = moneyValueOf(a);
  const right = moneyValueOf(b);
  if (left && right) return left.minor === right.minor && left.currency === right.currency;
  return a === b;
}
