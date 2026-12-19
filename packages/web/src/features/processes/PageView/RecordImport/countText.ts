import { hasMessage, t, type MessageKey } from "@/i18n";

/** Says `key` with `{count}` filled, from its `.one` message when the count is one. */
export function countText(count: number, key: MessageKey, params: Record<string, string> = {}) {
  const one = `${key}.one`;
  return t(count === 1 && hasMessage(one) ? one : key, { ...params, count: String(count) });
}
