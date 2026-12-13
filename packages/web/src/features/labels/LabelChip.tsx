import { useFragment } from "@apollo/client/react";

import { LabelChip_LabelFragmentDoc } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { LabelChipView } from "./LabelChipView";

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
    <LabelChipView name={name} colour={colour} note={archived ? t("labels.archived") : undefined} />
  );
}
