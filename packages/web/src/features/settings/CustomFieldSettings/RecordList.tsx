import { Checkbox, Input, Label, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type CustomFieldRecord, customCountText, recordGroups } from "./customFieldDisplay";

type Props = {
  records: readonly CustomFieldRecord[];
  /** The record whose fields the page shows. */
  chosenType: string;
  onChoose: (recordType: string) => void;
  search: string;
  onSearch: (search: string) => void;
  hideEmpty: boolean;
  onHideEmpty: (hidden: boolean) => void;
};

/** The left pane: a search, records grouped by area, and how many custom fields each has. */
export function RecordList({
  records,
  chosenType,
  onChoose,
  search,
  onSearch,
  hideEmpty,
  onHideEmpty,
}: Props) {
  const groups = recordGroups(records, { search, hideEmpty });
  return (
    <div className="flex w-full shrink-0 flex-col gap-3 bg-muted/40 p-4 max-md:hidden md:w-[19rem] md:border-r md:border-border">
      <Input
        type="search"
        value={search}
        placeholder={t("settings.customFields.search")}
        aria-label={t("settings.customFields.search")}
        onChange={(event) => onSearch(event.target.value)}
      />
      <Label className="flex items-center gap-2 text-[13px] font-normal">
        <Checkbox checked={hideEmpty} onCheckedChange={(next) => onHideEmpty(next)} />
        {t("settings.customFields.hideEmptyRecords")}
      </Label>
      {groups.map((group) => (
        <div key={group.key} className="flex flex-col gap-0.5">
          <p className="px-2 pt-2 pb-1 text-[11px] tracking-wide text-muted-foreground uppercase">
            {group.label}
          </p>
          {group.records.map((record) => (
            <button
              key={record.recordType}
              type="button"
              aria-current={record.recordType === chosenType}
              onClick={() => onChoose(record.recordType)}
              className={cn(
                "flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-sm",
                record.recordType === chosenType
                  ? "bg-foreground/10 font-semibold"
                  : "hover:bg-foreground/5",
              )}
            >
              <span className="truncate">{record.label}</span>
              <span className="shrink-0 text-[13px] font-normal text-muted-foreground">
                {customCountText(record.fields.length)}
              </span>
            </button>
          ))}
        </div>
      ))}
      {search.trim() !== "" && groups.length === 0 && (
        <p className="px-2 text-[13px] text-muted-foreground">
          {t("settings.customFields.noMatch", { query: search.trim() })}
        </p>
      )}
    </div>
  );
}
