import { hasMessage, t } from "@/i18n";
import { wordsOfId } from "@/lib/sentenceCase";

import { moduleOfId } from "./idWords";
import { moduleSectionLabel } from "./moduleSectionLabel";

/** What an object is called under its module's caption: its own label when the copy has one, else its id in words. */
export function objectLabel(object: string): string {
  const key = `settings.permissions.object.${object}`;
  return hasMessage(key) ? t(key) : wordsOfId(object);
}

/** What an object is called where no caption names its module: "Inventory · Category", or a core object's own label. */
export function fullObjectLabel(object: string): string {
  const module = moduleOfId(object);
  const label = objectLabel(object);
  return module === null ? label : `${moduleSectionLabel(module)} · ${label}`;
}

/** What an object is called inside a sentence: "Category in Inventory", or a core object's own label. */
export function objectInWords(object: string): string {
  const module = moduleOfId(object);
  const label = objectLabel(object);
  return module === null
    ? label
    : t("settings.permissions.objectInModule", {
        object: label,
        module: moduleSectionLabel(module),
      });
}
