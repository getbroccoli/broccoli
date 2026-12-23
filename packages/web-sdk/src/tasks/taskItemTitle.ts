import { t } from "../copy";
import type { TaskDecisionItem } from "./taskActions";

/** An item's title, its position when it has none, or that the reader can't open it. */
export function taskItemTitle({ readable, title, position }: TaskDecisionItem): string {
  if (readable === false) return t("tasks.decision.unreadableItem");
  return title || t("tasks.decision.item", { position: String(position) });
}
