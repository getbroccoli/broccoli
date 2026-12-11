import { createFileRoute } from "@tanstack/react-router";

import { CandidateReview, reviewSearch } from "@/features/sandbox";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

export const Route = createFileRoute("/sandbox-review/$runId")({
  validateSearch: reviewSearch,
  component: function SandboxReviewPage() {
    const { runId } = Route.useParams();
    const { return: returnPath } = Route.useSearch();
    return (
      <AuthCard title={t("sandbox.review.confirmTitle")}>
        <CandidateReview key={runId} runId={runId} returnPath={returnPath} />
      </AuthCard>
    );
  },
});
