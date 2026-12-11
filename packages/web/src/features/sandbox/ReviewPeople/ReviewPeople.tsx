import { Button, Command, CommandInput, CommandList } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ReviewPerson } from "../reviewApi";
import type { useReviewPeople } from "../useReviewPeople";
import { ReviewPersonRow } from "./ReviewPersonRow";

type Props = {
  people: ReturnType<typeof useReviewPeople>;
  ownerId?: string;
  currentUserId?: string;
  selectedId?: string;
  pending?: boolean;
  onPick: (person: ReviewPerson) => void;
};

export function ReviewPeople({
  people,
  ownerId,
  currentUserId,
  selectedId,
  pending,
  onPick,
}: Props) {
  const rows = people.page?.people ?? [];
  const personById = new Map(rows.map((row) => [row.id, row]));
  const nameCounts = new Map<string, number>();
  for (const { name } of rows) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  return (
    <div>
      <Command shouldFilter={false} aria-label={t("sandbox.review.choose")}>
        <CommandInput
          autoFocus
          aria-label={t("sandbox.review.search")}
          placeholder={t("sandbox.review.search")}
          value={people.search}
          maxLength={80}
          onValueChange={people.query}
        />
        <CommandList aria-busy={people.loading}>
          {!people.error &&
            rows.map((row) => {
              const manager = row.managerId ? personById.get(row.managerId) : undefined;
              return (
                <ReviewPersonRow
                  key={row.id}
                  row={row}
                  manager={manager}
                  managerIsCurrent={!!manager && manager.id === currentUserId}
                  duplicated={(nameCounts.get(row.name) ?? 0) > 1}
                  ownerId={ownerId}
                  current={row.id === currentUserId}
                  selected={row.id === selectedId}
                  disabled={row.id === currentUserId || !!pending || people.loading}
                  onPick={onPick}
                />
              );
            })}
        </CommandList>
      </Command>
      <p role="status" className="px-2 text-xs text-muted-foreground">
        {people.loading && t("sandbox.review.loading")}
        {people.error === "REOPEN" && t("sandbox.review.reopen")}
        {people.error === "RETRY" && t("sandbox.review.peopleUnavailable")}
        {!people.loading && !people.error && rows.length === 0 && t("sandbox.review.empty")}
      </p>
      {!people.error && people.page?.nextAfter && (
        <Button
          size="sm"
          variant="ghost"
          disabled={people.loading || pending}
          onClick={people.next}
        >
          {t("sandbox.review.more")}
        </Button>
      )}
      {people.error === "RETRY" && (
        <Button size="sm" variant="ghost" onClick={people.retry}>
          {t("sandbox.review.retry")}
        </Button>
      )}
    </div>
  );
}
