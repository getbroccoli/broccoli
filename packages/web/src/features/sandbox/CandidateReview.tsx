import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { chooseReviewPerson, requiresReviewReopen, type ReviewPerson } from "./reviewApi";
import { ReviewPeople } from "./ReviewPeople";
import { useReviewPeople } from "./useReviewPeople";

type Props = { runId: string; returnPath?: string };

export function CandidateReview({ runId, returnPath }: Props) {
  const base = `/api/sandbox-review/${encodeURIComponent(runId)}`;
  const people = useReviewPeople(`${base}/people`);
  const [selected, setSelected] = useState<{ person: ReviewPerson; revision: string } | null>(null);
  const [state, setState] = useState<"READY" | "PENDING" | "FAILED" | "REOPEN">("READY");
  const display = people.page?.display;
  const pending = state === "PENDING";
  const canConfirm =
    !!selected &&
    !pending &&
    state !== "REOPEN" &&
    people.error !== "REOPEN" &&
    selected.revision === people.page?.revision &&
    selected.person.id !== people.page?.currentUserId;

  async function confirm() {
    if (!selected || !canConfirm) return;
    setState("PENDING");
    try {
      const response = await chooseReviewPerson(`${base}/confirm`, {
        targetUserId: selected.person.id,
        revision: selected.revision,
        returnPath,
      });
      const { url } = (await response.json()) as { url: string };
      window.location.replace(url);
    } catch (error) {
      setState(requiresReviewReopen(error) ? "REOPEN" : "FAILED");
    }
  }

  return (
    <>
      <p className="mb-3 text-sm font-medium">{display?.name ?? t("sandbox.review.yourPreview")}</p>
      <div className="rounded-lg border">
        <ReviewPeople
          people={people}
          ownerId={people.page?.ownerId}
          currentUserId={people.page?.currentUserId}
          selectedId={selected?.person.id}
          pending={pending || state === "REOPEN"}
          onPick={(person) => {
            if (people.page?.revision) {
              setSelected({ person, revision: people.page.revision });
              setState("READY");
            }
          }}
        />
      </div>
      {selected && (
        <div className="mt-3 text-sm">
          <p>
            <bdi>{t("sandbox.review.destination", { name: selected.person.name })}</bdi>
            {" · "}
            <bdi>{selected.person.label}</bdi>
          </p>
          <p className="wrap-anywhere text-xs text-muted-foreground">
            {t("sandbox.review.account", { id: selected.person.id })}
          </p>
        </div>
      )}
      <p role="status" className="mt-3 text-sm text-muted-foreground">
        {pending && t("sandbox.review.switching")}
        {state === "FAILED" && t("sandbox.review.failed")}
        {state === "REOPEN" && t("sandbox.review.reopen")}
      </p>
      <p className="mt-3 text-xs text-muted-foreground">{t("sandbox.review.onlyYou")}</p>
      {display && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t("sandbox.banner.release", { release: display.release })}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="ghost" disabled={pending} onClick={() => cancelReview()}>
          {t("sandbox.review.cancel")}
        </Button>
        <Button disabled={!canConfirm} onClick={() => void confirm()}>
          {t("sandbox.review.confirm")}
        </Button>
      </div>
    </>
  );
}

/** The review page's Cancel: back to the page the owner came from, or Studio when it came alone. */
function cancelReview() {
  // Only the preview's banner links here with the page to return to; a bookmark or a new tab has none behind it.
  const cameFromPreview = new URL(window.location.href).searchParams.has("return");
  if (cameFromPreview && window.history.length > 1) window.history.back();
  else window.location.assign("/settings/studio");
}
