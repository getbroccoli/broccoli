import type { PublishPart, TermsSettingsPart } from "@broccoli/web-sdk/terms";

import { extensionPoint } from "@/lib/modules";

import type { Terms } from "./termsQueries";

/** Modules' parts of Settings › Employment terms. */
export const termsSettingsParts = extensionPoint<TermsSettingsPart>("Settings › Employment terms");

/** Each enabled module's part of the terms' record, with its edit. */
export function useTermsParts(terms: Terms) {
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  return termsSettingsParts.useParts().map((part) => ({ part, edit: part.useEdit(terms) }));
}

/** What each enabled module's drafts on the terms do when published from `startDate`. */
export function useModulePublish(termsId: string, startDate: string | null): PublishPart[] {
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  return termsSettingsParts.useParts().map((part) => part.usePublish(termsId, startDate));
}
