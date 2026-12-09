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

type Props = { name: string; release: string; subject: SessionQuery["me"] };

/** Across the top of every page of a sandbox: that it is one, its name and its build. */
export function SandboxBanner({ name, release, subject }: Props) {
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
      className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-300 px-4 py-1.5 text-[12.5px] text-amber-950"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <Cube aria-hidden className="size-4 shrink-0" />
        <span className="max-w-full truncate">
          {t("sandbox.banner.summary", { name, build: bannerBuild(release, readModulePackages()) })}
        </span>
      </div>
      {subject && (
        <span aria-hidden className="text-amber-950/40">
          |
        </span>
      )}
      {subject && (
        <p role="status" className="min-w-0 truncate font-medium">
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
          href={status.url}
          rel="noreferrer"
          className="inline-flex h-7 items-center rounded-md bg-foreground px-2.5 font-medium text-background hover:opacity-90"
        >
          {t("sandbox.review.choose")}
        </a>
      )}
      {status.kind !== "UNAVAILABLE" && status.liveOrigin && (
        <a href={status.liveOrigin} rel="noreferrer" className="underline underline-offset-2">
          {t("sandbox.review.back")}
        </a>
      )}
    </section>
  );
}
