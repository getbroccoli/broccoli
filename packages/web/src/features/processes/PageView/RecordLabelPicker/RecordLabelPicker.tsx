import { useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import type { LabelDetailsFragment } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { LabelChoices } from "./LabelChoices";

type Props = {
  record: { recordType: string; recordId: string };
  labels: readonly LabelDetailsFragment[];
};

export function RecordLabelPicker(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" />}>
        {t("labels.editRecord")}
      </PopoverTrigger>
      <PopoverContent className="w-72" aria-label={t("labels.editRecord")}>
        {open && <LabelChoices {...props} />}
      </PopoverContent>
    </Popover>
  );
}
