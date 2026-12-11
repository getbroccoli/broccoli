import { Cube } from "@phosphor-icons/react";
import { useFragment } from "@apollo/client/react";
import { useEffect, useState } from "react";

import { ProfileMenu_EmployeeFragmentDoc, type SessionQuery } from "@/__generated__/graphql";
import { t } from "@/i18n";
import { useReloadOnIdentityChange } from "@/lib/useIdentityChange";
import { readModulePackages } from "@/modulePackages";

import { DemoReviewPicker } from "./DemoReviewPicker";
import {
  readReview,
  requiresReviewReopen,
  SANDBOX_SESSION_CHANNEL,
  type ReviewStatus,
} from "./reviewApi";
import { bannerBuild } from "./sandboxPackageText";

type Props = { release: string; subject: SessionQuery["me"] };

/**
 * Across the top of every page of a preview: what it previews, who it is viewed as, and for the owner
 * viewing as themselves, Publish… back in live Studio.
 */
export function SandboxBanner({ release, subject }: Props) {
  const [review, setReview] = useState<ReviewStatus>({ kind: "UNAVAILABLE" });
  const [reopen, setReopen] = useState(false);
  const subjectId = subject?.id;
  useReloadOnIdentityChange(SANDBOX_SESSION_CHANNEL);
  useEffect(() => {
    if (!subjectId) return;
    const request = new AbortController();
    void readReview<ReviewStatus>("/api/sandbox-review", request.signal).then(
      (status) => {
        if (!request.signal.aborted) setReview(status);
      },
      (error: unknown) => {
        if (!request.signal.aborted && requiresReviewReopen(error)) setReopen(true);
      },
    );
    return () => request.abort();
  }, [subjectId]);
  const status = subject ? review : { kind: "UNAVAILABLE" as const };
  const employee = useFragment({
    fragment: ProfileMenu_EmployeeFragmentDoc,
    from: subject?.employee ?? null,
  });
  const person = status.kind === "DEMO" ? status.person : null;
  const label = subject?.isOwner
    ? "owner"
    : subject?.permissionProfiles.includes("ADMIN")
      ? "admin"
      : "employee";
  const subjectName =
    person?.name ??
    (employee.complete && employee.data?.firstName
      ? `${employee.data.firstName} ${employee.data.lastName}`.trim()
      : t(`sandbox.review.${label}`));

  return (
    <section
      aria-label={t("sandbox.banner.label")}
      className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 bg-amber-300 px-4 py-1.5 text-[13px] text-amber-950"
    >
      <div className="flex min-w-0 items-center gap-x-2">
        <Cube aria-hidden className="size-4 shrink-0" />
        <span className="max-w-full truncate">
          <b className="font-semibold">{t("sandbox.banner.label")}</b>
          {" · "}
          {t("sandbox.banner.summary", { build: bannerBuild(release, readModulePackages()) })}
        </span>
      </div>
      {subject && (
        <span aria-hidden className="text-amber-950/40">
          |
        </span>
      )}
      {subject && (
        <p role="status" className="min-w-0 truncate">
          {t("sandbox.review.subject", {
            name: subjectName,
            label: person?.label ?? t(`sandbox.review.${label}`),
          })}
        </p>
      )}
      {status.kind === "DEMO" && (
        <DemoReviewPicker ownerId={status.ownerId} currentUserId={status.userId} />
      )}
      {subject && reopen && <p role="status">{t("sandbox.review.reopen")}</p>}
      {status.kind === "CANDIDATE" && (
        <a
          href={reviewLinkWithReturn(status.url)}
          rel="noreferrer"
          className="inline-flex h-7 items-center rounded-md bg-foreground px-2.5 font-medium text-background hover:opacity-90"
        >
          {t("sandbox.review.choose")}
        </a>
      )}
      <span aria-hidden className="flex-1" />
      {status.kind !== "UNAVAILABLE" && status.liveOrigin && (
        <a href={status.liveOrigin} rel="noreferrer" className="underline underline-offset-2">
          {t("sandbox.review.back")}
        </a>
      )}
      {/* Live Studio publishes for the owner only; offer it while the preview shows the owner. */}
      {status.kind !== "UNAVAILABLE" &&
        status.liveOrigin &&
        subject?.isOwner &&
        (status.kind === "CANDIDATE" || status.userId === status.ownerId) && (
          <a
            href={`${status.liveOrigin}/settings/studio?publish=${encodeURIComponent(status.runId)}`}
            rel="noreferrer"
            className="inline-flex h-[30px] items-center rounded-lg bg-foreground px-3 font-medium text-background hover:opacity-90"
          >
            {t("sandbox.banner.publish")}
          </a>
        )}
    </section>
  );
}

/** The review page's link, carrying the page the owner leaves so a switch can return to it. */
function reviewLinkWithReturn(reviewUrl: string) {
  const path = `${window.location.pathname}${window.location.search}`;
  return `${reviewUrl}?return=${encodeURIComponent(path)}`;
}
