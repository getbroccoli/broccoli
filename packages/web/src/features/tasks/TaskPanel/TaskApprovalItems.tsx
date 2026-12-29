import { t } from "@/i18n";

type Item = {
  position: number;
  readable: boolean;
  title: string | null;
  code: string | null;
  comment: string | null;
};

type Props = { items: readonly Item[] };

/** Each decided item's outcome under an approval's decision line: "Approved" or "Rejected: reason". */
export function TaskApprovalItems({ items }: Props) {
  if (!items.some(({ code }) => code !== null)) return null;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {items.map((item) => (
        <li key={item.position} className="flex flex-wrap gap-x-2">
          <span className="font-medium">
            {item.readable
              ? item.title || t("tasks.decision.item", { position: String(item.position) })
              : t("tasks.decision.unreadableItem")}
          </span>
          <span className="min-w-0 whitespace-pre-line wrap-anywhere text-muted-foreground">
            {itemOutcome(item)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function itemOutcome({ code, comment }: Pick<Item, "code" | "comment">): string {
  if (code === "approved") return t("tasks.approval.itemApproved");
  if (code === "rejected") {
    return comment
      ? t("tasks.approval.itemRejectedWithReason", { reason: comment })
      : t("tasks.approval.itemRejected");
  }
  return "";
}
