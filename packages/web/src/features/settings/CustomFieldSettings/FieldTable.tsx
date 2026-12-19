import { ArrowUp } from "@phosphor-icons/react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Checkbox, Label, cn } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { AddFieldButton } from "./AddFieldButton";
import {
  type CustomFieldRecord,
  inListText,
  moduleNameOf,
  recordCopy,
  typeText,
} from "./customFieldDisplay";
import { CustomFieldPill } from "./CustomFieldPill";
import { type CustomFieldRow, customFieldRows } from "./customFieldRows";
import { ShownRuleText } from "./ShownWhenPicker";

type Props = {
  record: CustomFieldRecord;
  /** The modules Settings names, so Added by shows a module's name rather than its id. */
  modules: readonly { id: string; label: string }[];
  hideBuiltIn: boolean;
  onHideBuiltIn: (hidden: boolean) => void;
};

/** The record's fields from A to Z, and who added each; a built-in row opens nothing. */
export function FieldTable({ record, modules, hideBuiltIn, onHideBuiltIn }: Props) {
  const rows = customFieldRows(record, { hideBuiltIn });
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-start gap-3 px-4 py-4 max-md:hidden">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-[11px] tracking-wide text-muted-foreground">{record.label}</p>
          <h3 className="truncate text-lg font-semibold">{record.label}</h3>
          {whereText(record.recordType) && (
            <p className="text-[13px] text-muted-foreground">{whereText(record.recordType)}</p>
          )}
        </div>
        <AddFieldButton recordType={record.recordType} />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-y border-border px-4 py-2.5">
        <p className="text-[13px] text-muted-foreground max-md:hidden">
          {t("settings.customFields.countLine", {
            builtIn: String(record.builtInFields.length),
            custom: String(record.fields.length),
          })}
        </p>
        <Label className="ml-auto flex items-center gap-2 text-[13px] font-normal">
          <Checkbox checked={hideBuiltIn} onCheckedChange={(next) => onHideBuiltIn(next)} />
          {t("settings.customFields.hideBuiltIn")}
        </Label>
      </div>

      <table className="w-full text-sm">
        <thead className="text-left text-[11px] tracking-wide text-muted-foreground uppercase max-md:hidden">
          <tr className="border-b border-border">
            <th scope="col" aria-sort="ascending" className="px-4 py-2.5 font-medium">
              <span className="inline-flex items-center gap-1">
                {t("settings.customFields.column.field")}
                <ArrowUp size={10} aria-hidden />
              </span>
            </th>
            <th scope="col" className="px-4 py-2.5 font-medium">
              {t("settings.customFields.column.type")}
            </th>
            {record.hasList && (
              <th scope="col" className="px-4 py-2.5 font-medium">
                {t("settings.customFields.column.inList")}
              </th>
            )}
            <th scope="col" className="px-4 py-2.5 font-medium">
              {t("settings.customFields.column.addedBy")}
            </th>
            <th scope="col" className="px-4 py-2.5 font-medium">
              {t("settings.customFields.column.shown")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <FieldRow key={row.id} row={row} record={record} modules={modules} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

type RowProps = {
  row: CustomFieldRow;
  record: CustomFieldRecord;
  modules: readonly { id: string; label: string }[];
};

/** One field: a built-in as plain text; a module or Settings field opens its drawer. */
function FieldRow({ row, record, modules }: RowProps) {
  const navigate = useNavigate();
  // The drawer keeps the record the page shows, so closing it comes back to that record.
  const search = useSearch({ from: "/_authenticated/settings/custom-fields" });
  const field = record.fields.find(({ id }) => id === row.id);
  const builtIn = record.builtInFields.find(({ name }) => name === row.id);
  const type = field
    ? typeText(field)
    : typeText({ type: builtIn?.kind ?? "text", options: builtIn?.options ?? [] });
  const addedBy = addedByOf(row, modules);
  const rule = (field ?? builtIn)?.shownWhen;

  return (
    <tr
      className={cn(
        "border-b border-border last:border-0 max-md:flex max-md:items-start max-md:gap-3 max-md:px-4 max-md:py-3",
        field && "cursor-pointer hover:bg-muted/50",
        row.inactive && "text-muted-foreground",
      )}
      onClick={
        field
          ? () =>
              void navigate({
                to: "/settings/custom-fields/$fieldId",
                params: { fieldId: field.id },
                search,
              })
          : undefined
      }
    >
      <th
        scope="row"
        className="px-4 py-3 text-left font-normal max-md:min-w-0 max-md:flex-1 max-md:px-0 max-md:py-0 md:w-[34%]"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold [overflow-wrap:anywhere] md:font-normal">
            {field ? (
              <Link
                to="/settings/custom-fields/$fieldId"
                params={{ fieldId: field.id }}
                className="hover:underline"
              >
                {row.label}
              </Link>
            ) : (
              row.label
            )}
          </span>
          {row.inactive && (
            <CustomFieldPill variant="outline">
              {t("settings.customFields.inactive")}
            </CustomFieldPill>
          )}
          {field?.sensitive && (
            <CustomFieldPill variant="sensitive">
              {t("settings.permissions.fields.sensitiveBadge")}
            </CustomFieldPill>
          )}
        </span>
        <span className="block text-[13px] text-muted-foreground md:hidden">
          {[type, field?.inList && t("settings.customFields.inList.suffix")]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {rule && (
          <span className="block text-[13px] text-muted-foreground md:hidden">
            {t("settings.customFields.shown.moduleRule")}{" "}
            <ShownRuleText rule={rule} record={record} />
          </span>
        )}
      </th>
      <td className="px-4 py-3 max-md:hidden">{type}</td>
      {record.hasList && (
        <td className="px-4 py-3 max-md:hidden">{field ? inListText(field.inList) : ""}</td>
      )}
      <td className="px-4 py-3 max-md:hidden">
        {addedBy.pill ? <CustomFieldPill>{addedBy.pill}</CustomFieldPill> : addedBy.text}
      </td>
      <td className={cn("px-4 py-3 max-md:hidden", !rule && "text-muted-foreground")}>
        {rule ? (
          <ShownRuleText rule={rule} record={record} />
        ) : (
          t("settings.customFields.shown.always")
        )}
      </td>
      <td className="hidden max-md:block">
        {phonePillOf(row, addedBy) && (
          <CustomFieldPill variant={row.inactive ? "outline" : "muted"}>
            {phonePillOf(row, addedBy)}
          </CustomFieldPill>
        )}
      </td>
    </tr>
  );
}

type AddedBy = { text: string | null; pill: string | null };

/** What Added by shows: a Built-in badge, "Settings", or the module's name. */
function addedByOf(
  row: CustomFieldRow,
  modules: readonly { id: string; label: string }[],
): AddedBy {
  if (row.addedBy.kind === "builtIn") {
    return { text: null, pill: t("settings.customFields.addedBy.builtIn") };
  }
  if (row.addedBy.kind === "settings") {
    return { text: t("settings.customFields.addedBy.settings"), pill: null };
  }
  return { text: moduleNameOf(modules, row.addedBy.module), pill: null };
}

/** The phone's badge: Inactive, Built-in or the module's name; a Settings field has none. */
function phonePillOf(row: CustomFieldRow, addedBy: AddedBy): string | null {
  if (row.inactive) return t("settings.customFields.inactive");
  if (row.addedBy.kind === "builtIn") return addedBy.pill;
  if (row.addedBy.kind === "module") return addedBy.text;
  return null;
}

function whereText(recordType: string): string | null {
  const key = recordCopy(recordType).where;
  return key ? t(key) : null;
}
