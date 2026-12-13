import { t } from "@/i18n";

import { ReviewPeople } from "./ReviewPeople";
import { useReviewPeople } from "./useReviewPeople";

type Props = {
  ownerId: string;
  currentUserId: string;
  profileKey: string;
  pending: boolean;
  error: "FAILED" | "REOPEN" | null;
  onPick: (id: string) => void;
};

export function DemoReviewChoices({
  ownerId,
  currentUserId,
  profileKey,
  pending,
  error,
  onPick,
}: Props) {
  const people = useReviewPeople("/api/sandbox-review/people", profileKey);
  return (
    <>
      <ReviewPeople
        people={people}
        ownerId={ownerId}
        currentUserId={currentUserId}
        pending={pending || error === "REOPEN"}
        onPick={({ id }) => onPick(id)}
      />
      <p role="status" className="px-2 text-xs text-muted-foreground">
        {pending && t("sandbox.review.switching")}
        {error === "FAILED" && t("sandbox.review.failed")}
        {error === "REOPEN" && t("sandbox.review.reopen")}
      </p>
      <p className="px-2 text-xs text-muted-foreground">{t("sandbox.review.onlyYou")}</p>
    </>
  );
}
