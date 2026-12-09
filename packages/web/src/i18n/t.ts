import { fillMessage } from "@getbroccoli/web-sdk/i18n";

import { en } from "./en";

export type MessageKey = keyof typeof en;

/** Whether `key` names a message, so a key built at runtime can be said or left to another label. */
export function hasMessage(key: string): key is MessageKey {
  return Object.hasOwn(en, key);
}

/** Returns the user-facing text for `key`, with each `{name}` replaced by `params.name`. */
export function t(key: MessageKey, params: Record<string, string> = {}): string {
  return fillMessage(en[key], params);
}
