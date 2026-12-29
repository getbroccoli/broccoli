import { t } from "@/i18n";

/** A value a task's text may name: what is stored, and what the admin reads and types. */
export interface FieldToken {
  stored: string;
  shown: string;
}

/** The tokens for the first name and what the form or the event holds, one per name. */
export function tokensOf(
  fields: readonly { name: string; label: string }[],
  hasPerson = true,
): FieldToken[] {
  const named = fields
    .filter(({ label }) => label.trim())
    .map(({ name, label }) => ({ stored: `{event.${name}}`, shown: `{${label.trim()}}` }));
  const person = { stored: "{firstName}", shown: `{${t("processBuilder.token.firstName")}}` };
  const all = hasPerson ? [person, ...named] : named;
  return all.filter(({ shown }, index) => all.findIndex((one) => one.shown === shown) === index);
}

/** The tokens with a case's values for what the admin reads; a value it lacks keeps its name. */
export function filledTokens(
  tokens: readonly FieldToken[],
  { firstName, values }: { firstName: string; values: Record<string, string | null> },
): FieldToken[] {
  const valueOf = new Map([
    ["{firstName}", firstName],
    ...Object.entries(values).map(([name, value]) => [`{event.${name}}`, value ?? ""] as const),
  ]);
  return tokens.map(({ stored, shown }) => ({ stored, shown: valueOf.get(stored) || shown }));
}

export function shownText(text: string, tokens: readonly FieldToken[]): string {
  return tokens.reduce((shown, token) => shown.replaceAll(token.stored, () => token.shown), text);
}

export function storedText(text: string, tokens: readonly FieldToken[]): string {
  return tokens.reduce((stored, token) => stored.replaceAll(token.shown, () => token.stored), text);
}
