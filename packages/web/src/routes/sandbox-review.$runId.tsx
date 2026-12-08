import { createFileRoute } from "@tanstack/react-router";

import { CandidateReview } from "@/features/sandbox";
import { t } from "@/i18n";
import { AuthCard } from "@/shell";

export const Route = createFileRoute("/sandbox-review/$runId")({
  component: function SandboxReviewPage() {
    const { runId } = Route.useParams();
    return (
      <AuthCard title={t("sandbox.review.confirmTitle")}>
        <CandidateReview key={runId} runId={runId} />
      </AuthCard>
    );
  },
});
