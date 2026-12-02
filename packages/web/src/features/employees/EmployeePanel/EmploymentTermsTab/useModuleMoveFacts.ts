import { type MoveFacts, type TermsMove, useWebModules } from "@/lib/modules";

/** What a terms move does to each enabled module's settings, for its save line. */
export function useModuleMoveFacts(move: TermsMove | null): MoveFacts[] {
  const parts = useWebModules().flatMap(({ employmentTerms }) =>
    employmentTerms ? [employmentTerms.useMoveFacts] : [],
  );
  // The modules are fixed for the page's life, so each render calls the same hooks in order.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  return parts.map((useMoveFacts) => useMoveFacts(move));
}
