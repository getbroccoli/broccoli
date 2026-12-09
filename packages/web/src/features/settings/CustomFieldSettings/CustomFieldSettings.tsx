import { useQuery } from "@apollo/client/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Label, Skeleton } from "@getbroccoli/web-sdk/ui";

import { CustomFieldRecordsDocument, ModuleOptionsSettingsDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { AddFieldButton } from "./AddFieldButton";
import { chosenRecord, type CustomFieldRecord, customCountText } from "./customFieldDisplay";
import { FieldTable } from "./FieldTable";
import { RecordList } from "./RecordList";

/** Settings › Custom fields: every record that takes custom fields, and each record's fields A–Z. */
export function CustomFieldSettings() {
  // Definitions change in Settings alone, but another admin may change them while this page is open.
  const { data, error, refetch } = useQuery(CustomFieldRecordsDocument, {
    fetchPolicy: "cache-and-network",
  });
  const { record: recordType } = useSearch({ from: "/_authenticated/settings/custom-fields" });
  // Settings names the modules it lists options for; a module without options shows its id.
  const modules =
    useQuery(ModuleOptionsSettingsDocument, { fetchPolicy: "cache-first" }).data?.moduleOptions ??
    [];
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [hideEmpty, setHideEmpty] = useState(false);
  const [hideBuiltIn, setHideBuiltIn] = useState(false);
  const records = data?.customFieldRecords ?? [];
  const chosen = chosenRecord(records, recordType);
  const choose = (nextType: string) =>
    void navigate({
      to: "/settings/custom-fields",
      search: { record: nextType },
      replace: true,
    });

  return (
    <section aria-labelledby="custom-field-settings-title" className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="custom-field-settings-title" className="text-lg font-semibold">
            {t("settings.customFields.title")}
          </h2>
          <p className="max-w-[62ch] text-sm text-muted-foreground">
            {t("settings.customFields.description")}
          </p>
        </div>
        {chosen && <AddFieldButton recordType={chosen.recordType} className="shrink-0 md:hidden" />}
      </div>
      {data ? (
        chosen ? (
          <>
            <RecordPicker
              records={records}
              chosen={chosen}
              onChoose={choose}
              className="md:hidden"
            />
            <div className="flex min-h-[28rem] flex-col overflow-hidden rounded-xl border border-border md:flex-row">
              <RecordList
                records={records}
                chosenType={chosen.recordType}
                onChoose={choose}
                search={search}
                onSearch={setSearch}
                hideEmpty={hideEmpty}
                onHideEmpty={setHideEmpty}
              />
              <FieldTable
                record={chosen}
                modules={modules}
                hideBuiltIn={hideBuiltIn}
                onHideBuiltIn={setHideBuiltIn}
              />
            </div>
          </>
        ) : (
          <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
            {t("settings.customFields.empty")}
          </p>
        )
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-destructive">{t("settings.customFields.loadFailed")}</p>
          <Button type="button" variant="outline" onClick={() => void refetch()}>
            {t("settings.customFields.retry")}
          </Button>
        </div>
      ) : (
        <Skeleton className="h-[420px] rounded-xl" />
      )}
    </section>
  );
}

type RecordPickerProps = {
  records: readonly CustomFieldRecord[];
  chosen: CustomFieldRecord;
  onChoose: (recordType: string) => void;
  className?: string;
};

/** The phone's record picker, in place of the left pane. */
function RecordPicker({ records, chosen, onChoose, className }: RecordPickerProps) {
  return (
    <div className={className}>
      <Label htmlFor="custom-field-record" className="mb-2 text-[13px]">
        {t("settings.customFields.record")}
      </Label>
      <select
        id="custom-field-record"
        className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        value={chosen.recordType}
        onChange={(event) => onChoose(event.target.value)}
      >
        {records.map((record) => (
          <option key={record.recordType} value={record.recordType}>
            {t("settings.customFields.recordOption", {
              record: record.label,
              count: customCountText(record.fields.length),
            })}
          </option>
        ))}
      </select>
    </div>
  );
}
