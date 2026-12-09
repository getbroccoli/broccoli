import { useQuery } from "@apollo/client/react";
import { ClipboardText } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@getbroccoli/web-sdk/ui";

import { SandboxSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { releaseMoment, reviewedPackages } from "./sandboxCardText";
import { creatorName } from "./sandboxText";

/** The builds an agent asks the owner to review, each with the way into its sandbox. */
export function SandboxReviewRequests() {
  const overview = useQuery(SandboxSettingsDocument, { fetchPolicy: "cache-first" }).data
    ?.sandboxes;
  const requests = overview?.reviewRequests ?? [];
  if (!overview || requests.length === 0) return null;
  const now = new Date();

  return (
    <div className="flex flex-col gap-3">
      {requests.map((request) => {
        const sandbox = overview.items.find(({ id }) => id === request.sandbox.id);
        if (!sandbox) return null;
        return (
          <div
            key={request.id}
            className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 px-5 py-4"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
              <ClipboardText aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {t("sandboxes.review.title", {
                  who: creatorName(sandbox),
                  build: reviewedPackages(sandbox.packages, sandbox.release),
                })}
              </p>
              <p className="text-[12.5px] text-muted-foreground">
                {t("sandboxes.review.detail", {
                  sandbox: sandbox.name,
                  startingData: t(`sandboxes.startingData.${sandbox.startingData}`).toLowerCase(),
                  when: releaseMoment(request.requestedAt, now, "short"),
                })}
              </p>
            </div>
            <Link
              to="/settings/sandboxes/$sandboxId"
              params={{ sandboxId: sandbox.id }}
              className={buttonVariants({ size: "sm" })}
            >
              {t("sandboxes.review.open")}
            </Link>
          </div>
        );
      })}
    </div>
  );
}
