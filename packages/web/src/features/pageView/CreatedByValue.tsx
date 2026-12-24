import { useRouteContext } from "@tanstack/react-router";
import { cn } from "@getbroccoli/web-sdk/ui";

import { authorInitials, authorName, type HistoryLine, isPersonAuthor } from "@/features/records";

export type RecordAuthor = HistoryLine["author"];

/** Who created a record, as its history names them: their initials and name; nothing when unknown. */
export function CreatedByValue({ author }: { author: RecordAuthor | null }) {
  const { me } = useRouteContext({ from: "/_authenticated" });
  if (!author) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
          isPersonAuthor(author) ? "avatar-tint text-white" : "bg-brand-soft text-brand-deep",
        )}
      >
        {authorInitials(author, me.id)}
      </span>
      <span className="truncate">{authorName(author, me.id)}</span>
    </span>
  );
}
