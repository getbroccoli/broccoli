import { useState } from "react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { chooseReviewPerson, requiresReviewReopen, type ReviewPerson } from "./reviewApi";
import { ReviewPeople } from "./ReviewPeople";
import { useReviewPeople } from "./useReviewPeople";

type Props = { runId: string };

export function CandidateReview({ runId }: Props) {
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
      const response = await chooseReviewPerson(
        `${base}/confirm`,
        selected.person.id,
        selected.revision,
      );
      const { url } = (await response.json()) as { url: string };
      window.location.replace(url);
    } catch (error) {
      setState(requiresReviewReopen(error) ? "REOPEN" : "FAILED");
    }
  }

  return (
    <>
      {display && (
        <div className="mb-3">
          <p className="text-sm font-medium">{display.name}</p>
          <p className="text-xs text-muted-foreground">
            {t("sandbox.banner.release", { release: display.release })} · {runId}
          </p>
        </div>
      )}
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
      <p className="mt-3 text-xs text-muted-foreground">{t("sandbox.review.candidatePeople")}</p>
      <p className="mt-1 text-xs text-muted-foreground">{t("sandbox.review.recorded")}</p>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => window.location.replace("/")}
        >
          {t("sandbox.review.cancel")}
        </Button>
        <Button disabled={!canConfirm} onClick={() => void confirm()}>
          {t("sandbox.review.confirm")}
        </Button>
      </div>
    </>
  );
}
