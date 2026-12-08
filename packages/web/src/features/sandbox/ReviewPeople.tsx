import { Check } from "@phosphor-icons/react";
import { Button, Command, CommandInput, CommandItem, CommandList } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { ReviewPerson } from "./reviewApi";
import type { useReviewPeople } from "./useReviewPeople";

interface ReviewPeopleProps {
  people: ReturnType<typeof useReviewPeople>;
  ownerId?: string;
  currentUserId?: string;
  selectedId?: string;
  pending?: boolean;
  onPick: (person: ReviewPerson) => void;
}

export function ReviewPeople({
  people,
  ownerId,
  currentUserId,
  selectedId,
  pending,
  onPick,
}: ReviewPeopleProps) {
  const rows = people.page?.people ?? [];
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
              const current = row.id === currentUserId;
              const selected = row.id === selectedId;
              const duplicated = (nameCounts.get(row.name) ?? 0) > 1;
              return (
                <CommandItem
                  key={row.id}
                  value={row.id}
                  disabled={current || pending || people.loading}
                  onSelect={() => onPick(row)}
                >
                  <span
                    aria-hidden
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium"
                  >
                    {row.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => [...part][0])
                      .join("")
                      .toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <bdi className="block truncate">
                      {row.name}
                      {duplicated ? ` · ${row.id.slice(-6)}` : ""}
                    </bdi>
                    <bdi className="block truncate text-xs text-muted-foreground">{row.label}</bdi>
                  </span>
                  {row.id === ownerId || row.sample ? (
                    <span className="text-xs text-muted-foreground">
                      {t(row.id === ownerId ? "sandbox.review.you" : "sandbox.review.sample")}
                    </span>
                  ) : null}
                  {current ? <span className="text-xs">{t("sandbox.review.current")}</span> : null}
                  {selected ? <Check size={16} aria-label={t("sandbox.review.selected")} /> : null}
                </CommandItem>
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
