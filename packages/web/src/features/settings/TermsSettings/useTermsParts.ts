import {
  type PublishPart,
  type TermsSectionEdit,
  type TermsSettingsPart,
  useWebModules,
} from "@/lib/modules";

import type { Terms } from "./termsQueries";

/** Each enabled module's part of the terms' record, with its edit. */
export function useTermsParts(terms: Terms) {
  const parts = useWebModules().flatMap(({ id, termsSettings }) =>
    termsSettings ? [{ id, part: termsSettings }] : [],
  );
  const edits = new Map<string, TermsSectionEdit>();
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  for (const { id, part } of parts) edits.set(id, part.useEdit(terms));
  return { parts, edits };
}

/** What each enabled module's drafts on the terms do when published from `startDate`. */
export function useModulePublish(termsId: string, startDate: string | null): PublishPart[] {
  const parts: TermsSettingsPart[] = useWebModules().flatMap(({ termsSettings }) =>
    termsSettings ? [termsSettings] : [],
  );
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  return parts.map(({ usePublish }) => usePublish(termsId, startDate));
}
