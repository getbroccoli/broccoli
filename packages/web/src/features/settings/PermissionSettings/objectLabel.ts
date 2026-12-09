import { hasMessage, t } from "@/i18n";

/** What the editor calls an object: its own label when the copy has one, else its id in sentence case. */
export function objectLabel(object: string): string {
  const key = `settings.permissions.object.${object}`;
  if (hasMessage(key)) return t(key);
  const words = object.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
