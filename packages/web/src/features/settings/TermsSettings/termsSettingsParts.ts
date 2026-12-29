import { useViewer } from "@getbroccoli/web-sdk/people";
import type { PublishPart, TermsSettingsPart } from "@getbroccoli/web-sdk/terms";

import { extensionPoint } from "@/lib/modules";

import type { Terms } from "./termsQueries";

/** Modules' parts of Settings › People › Employment terms. */
export const termsSettingsParts = extensionPoint<TermsSettingsPart>(
  "Settings › People › Employment terms",
);

/** Each enabled module's part the person holds the operation of, so a part they may not change does not show. */
export function useTermsSettingsParts(): TermsSettingsPart[] {
  const me = useViewer();
  // The modules and the person's operations are fixed for the page's life, so each render maps the same parts.
  return termsSettingsParts
    .useParts()
    .filter(({ operation }) => operation === undefined || me.operations.includes(operation));
}

/** Each part's edit of the terms' record. */
export function useTermsParts(terms: Terms) {
  return useTermsSettingsParts().map((part) => ({ part, edit: part.useEdit(terms) }));
}

/** What each part's drafts on the terms do when published from `startDate`. */
export function useModulePublish(termsId: string, startDate: string | null): PublishPart[] {
  // A holder of terms publishes every part's drafts, including those they may not edit.
  return termsSettingsParts.useParts().map((part) => part.usePublish(termsId, startDate));
}
