import { Input, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { SensitiveFieldChoice } from "../PermissionSettings/sensitiveFieldChoice";
import { type CustomFieldRecord, fieldTypeName, recordCopy } from "./customFieldDisplay";
import { OptionList } from "./CustomFieldOptions";
import { SwitchRow } from "./CustomFieldSwitch";
import type { CustomFieldDraft } from "./customFieldDraft";
import { SensitiveFieldList, type SensitiveProfileRow } from "./SensitiveFieldList";
import { ShownWhenPicker } from "./ShownWhenPicker";

/** The types the Type select offers, in the order the board lists them. */
const FIELD_TYPES = ["TEXT", "NUMBER", "DATE", "BOOLEAN", "CHOICE", "PERSON"] as const;

type Props = {
  record: CustomFieldRecord;
  /** The saved field's id, so "Show only when" never offers the field itself; null for a new one. */
  fieldId: string | null;
  draft: CustomFieldDraft;
  onChange: (draft: CustomFieldDraft) => void;
  /** A saved field keeps its type and edits its options' activity instead of removing them. */
  saved: boolean;
  disabled: boolean;
  labelError: string | null;
  /** A muted heads-up that another field on the record has the label typed. */
  labelNote: string | null;
  optionsError: string | null;
  activeError: string | null;
  /** Whether the caller may make the field sensitive and choose its profiles. */
  canManageSensitive: boolean;
  /** The profiles the drawer offers the field to, when it can be sensitive. */
  sensitiveProfiles: readonly SensitiveProfileRow[];
  onProfileChange: (key: string, choice: SensitiveFieldChoice) => void;
};

/** A field's editable parts: label, type, options, list column, when it shows, sensitive and its profiles, position and activity. */
export function CustomFieldForm({
  record,
  fieldId,
  draft,
  onChange,
  saved,
  disabled,
  labelError,
  labelNote,
  optionsError,
  activeError,
  canManageSensitive,
  sensitiveProfiles,
  onProfileChange,
}: Props) {
  const copy = recordCopy(record.recordType);
  const change = (edits: Partial<CustomFieldDraft>) => onChange({ ...draft, ...edits });
  return (
    <>
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="custom-field-label">{t("settings.customFields.label")}</Label>
          <Input
            id="custom-field-label"
            value={draft.label}
            autoFocus={!saved}
            readOnly={disabled}
            aria-invalid={labelError ? true : undefined}
            onChange={(event) => change({ label: event.target.value })}
          />
          {saved && (
            <p className="text-[13px] text-muted-foreground">
              {t("settings.customFields.labelHint")}
            </p>
          )}
          {labelNote && <p className="text-[13px] text-muted-foreground">{labelNote}</p>}
          {labelError && <p className="text-[13px] text-destructive">{labelError}</p>}
        </div>
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor="custom-field-type">{t("settings.customFields.type")}</Label>
          {saved ? (
            <p className="flex h-8 items-center rounded-lg border border-input bg-muted/50 px-2.5 text-sm text-muted-foreground">
              {fieldTypeName(draft.type)}
            </p>
          ) : (
            <select
              id="custom-field-type"
              className="h-8 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              value={draft.type}
              disabled={disabled}
              onChange={(event) => change({ type: event.target.value, options: [] })}
            >
              {FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {fieldTypeName(type)}
                </option>
              ))}
            </select>
          )}
          <p className="text-[13px] text-muted-foreground">
            {t(saved ? "settings.customFields.typeFixed" : "settings.customFields.typeHint")}
          </p>
        </div>
      </div>

      {draft.type === "CHOICE" && (
        <OptionList
          options={draft.options}
          onChange={(options) => change({ options })}
          saved={saved}
          disabled={disabled}
          error={optionsError}
        />
      )}

      {record.hasList && copy.listSwitch && (
        <SwitchRow
          id="custom-field-in-list"
          label={t(copy.listSwitch)}
          hint={t("settings.customFields.listSwitchHint")}
          checked={draft.inList}
          disabled={disabled}
          onChange={(inList) => change({ inList })}
        />
      )}

      <ShownWhenPicker
        record={record}
        fieldId={fieldId}
        rule={draft.shownWhen}
        disabled={disabled}
        onChange={(shownWhen) => change({ shownWhen })}
      />

      {record.permissionObject !== null && (
        <div className="flex flex-col gap-5 border-t border-border pt-6">
          <SwitchRow
            id="custom-field-sensitive"
            label={t("settings.permissions.fields.sensitiveBadge")}
            hint={t(
              canManageSensitive
                ? "settings.customFields.sensitiveHint"
                : "settings.customFields.sensitiveReadOnly",
            )}
            checked={draft.sensitive}
            disabled={disabled || !canManageSensitive}
            onChange={(sensitive) => change({ sensitive })}
          />
          {draft.sensitive && canManageSensitive && (
            <SensitiveFieldList
              rows={sensitiveProfiles}
              recordLabel={record.label}
              disabled={disabled || !draft.active}
              inactive={!draft.active}
              onChange={onProfileChange}
            />
          )}
        </div>
      )}

      {saved && (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="custom-field-position">{t("settings.customFields.position")}</Label>
            <Input
              id="custom-field-position"
              type="number"
              className="w-32"
              value={draft.position ?? ""}
              disabled={disabled}
              onChange={(event) => {
                const position = Number(event.target.value);
                if (Number.isFinite(position)) change({ position });
              }}
            />
            <p className="text-[13px] text-muted-foreground">
              {t("settings.customFields.positionHint")}
            </p>
          </div>
          <div className="flex flex-col gap-2 border-t border-border pt-6">
            <SwitchRow
              id="custom-field-active"
              label={t("settings.customFields.active")}
              hint={t("settings.customFields.activeHint")}
              checked={draft.active}
              disabled={disabled}
              onChange={(active) => change({ active })}
            />
            {activeError && (
              <p role="alert" className="text-sm text-destructive">
                {activeError}
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}
