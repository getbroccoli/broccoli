import { useFragment } from "@apollo/client/react";
import { cn } from "@getbroccoli/web-sdk/ui";

import { LabelChip_LabelFragmentDoc } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { COLOUR_CLASSES } from "./labelColours";

type Props = {
  id: string;
};

export function LabelChip({ id }: Props) {
  const { data: label, complete } = useFragment({
    fragment: LabelChip_LabelFragmentDoc,
    from: { __typename: "Label", id },
  });
  if (!complete) return null;
  const { name, colour, archived } = label;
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
