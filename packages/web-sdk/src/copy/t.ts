import { sharedEn } from "./en";

export type MessageKey = keyof typeof sharedEn;

/** Returns the shared copy for `key`, with each `{name}` replaced by `params.name`. */
export function t(key: MessageKey, params: Record<string, string> = {}): string {
  return fillMessage(sharedEn[key], params);
}

/** A module's own `t`, over the shared copy and the copy the module brings with it. */
export function moduleT<Messages extends Record<string, string>>(messages: Messages) {
  const all: Record<string, string> = { ...sharedEn, ...messages };
  return (key: MessageKey | keyof Messages, params: Record<string, string> = {}): string =>
    fillMessage(all[key as string]!, params);
}

/** `text` with each `{name}` replaced by `params.name`; an unknown name stays as written. */
export function fillMessage(text: string, params: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => params[name] ?? placeholder);
}
