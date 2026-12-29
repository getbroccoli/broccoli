/**
 * One stored `onlyRecords` value with its object keys, and any string value lists, sorted so equal
 * narrowings compare equal whatever their key and value order.
 */
export function canonicalOnlyRecords(onlyRecords: unknown): unknown {
  if (Array.isArray(onlyRecords)) {
    return onlyRecords.every((value): value is string => typeof value === "string")
      ? [...onlyRecords].toSorted()
      : onlyRecords.map(canonicalOnlyRecords);
  }
  if (typeof onlyRecords !== "object" || onlyRecords === null) return onlyRecords;
  const record = onlyRecords as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .toSorted()
      .map((key) => [key, canonicalOnlyRecords(record[key])]),
  );
}

/** A stable text key for a stored `onlyRecords`, absent when it is undefined. */
export function onlyRecordsKey(onlyRecords: unknown): string | undefined {
  return onlyRecords === undefined ? undefined : JSON.stringify(canonicalOnlyRecords(onlyRecords));
}
