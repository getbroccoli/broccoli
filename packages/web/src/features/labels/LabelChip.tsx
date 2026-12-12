import { cn } from "@getbroccoli/web-sdk/ui";

import type { LabelDetailsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { COLOUR_CLASSES } from "./labelColours";

export function LabelChip({
  name,
  colour,
  archived,
}: Pick<LabelDetailsFragment, "name" | "colour" | "archived">) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        COLOUR_CLASSES[colour],
      )}
    >
      <span className="[overflow-wrap:anywhere]">{name}</span>
      {archived && <span>· {t("labels.archived")}</span>}
    </span>
  );
}

export function LabelChips({ labels }: { labels: readonly LabelDetailsFragment[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {labels.map((label) => (
        <LabelChip key={label.id} {...label} />
      ))}
    </span>
  );
}
