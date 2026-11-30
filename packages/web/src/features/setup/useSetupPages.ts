import { useRouteContext } from "@tanstack/react-router";

import { backReopensReview, nextPage, previousPage, type SetupStepId } from "./SetupLayout";

/**
 * The pages before and after `page` in this instance's setup flow; no previous one when
 * the owner cannot go back from `page`, and whether going back reopens the import review.
 */
export function useSetupPages(page: SetupStepId) {
  const { setupFlow } = useRouteContext({ from: "__root__" });
  return {
    previous: previousPage(page, setupFlow),
    next: nextPage(page, setupFlow),
    reopensReview: backReopensReview(page, setupFlow),
  };
}
