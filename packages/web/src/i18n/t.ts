import { en } from "./en";

export type MessageKey = keyof typeof en;

/** Returns the user-facing text for `key`, with each `{name}` replaced by `params.name`. */
export function t(key: MessageKey, params: Record<string, string> = {}): string {
  return fill(en[key], params);
}

/** A module's own `t`, over the app's keys and the copy the module brings with it. */
export function moduleT<Messages extends Record<string, string>>(messages: Messages) {
  const all: Record<string, string> = { ...en, ...messages };
  return (key: MessageKey | keyof Messages, params: Record<string, string> = {}): string =>
    fill(all[key as string]!, params);
}

function fill(text: string, params: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => params[name] ?? placeholder);
}
