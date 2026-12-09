import { useQuery } from "@getbroccoli/web-sdk/data";
import type { TermsMove } from "@getbroccoli/web-sdk/terms";

import { TermsChangeTimeOffPreviewDocument } from "../__generated__/graphql";

/**
 * Everyone's rules before and after a move being edited, the first person's as `preview`, null
 * without one or until read, and its read's state.
 */
export function useMovePreview(move: TermsMove | null) {
  // Read afresh each time, as the tab's own preview is: a save or cancel since may change it.
  const { data, loading, error } = useQuery(TermsChangeTimeOffPreviewDocument, {
    variables: { input: move ?? { employeeIds: [], termsId: null, startDate: "" } },
    fetchPolicy: "network-only",
    skip: !move,
  });
  const moves = (move && data?.termsChangePreview.moves) || [];
  return {
    preview: moves[0] ?? null,
    moves,
    loading: Boolean(move) && loading,
    failed: Boolean(move) && Boolean(error),
  };
}
