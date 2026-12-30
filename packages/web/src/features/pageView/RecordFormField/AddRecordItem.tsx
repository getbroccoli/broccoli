import { Plus } from "@phosphor-icons/react";
import { CommandItem } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { ADD_RECORD_OPTION } from "../recordOptionValue";

type Props = {
  title: string;
  adding: boolean;
  /** Why the last try added nothing. */
  refusal: string | null;
  onAdd: () => void;
};

/** A record picker's last row, which adds a record named as typed. */
export function AddRecordItem({ title, adding, refusal, onAdd }: Props) {
  return (
    <>
      <CommandItem forceMount value={ADD_RECORD_OPTION} disabled={adding} onSelect={onAdd}>
        <Plus aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{t("processes.form.addRecord", { title })}</span>
      </CommandItem>
      {refusal && (
        <p className="px-2 py-1.5 text-xs text-destructive" role="alert">
          {refusal}
        </p>
      )}
    </>
  );
}
