import { Folder } from "@phosphor-icons/react";
import { FieldError, Label } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type PlaceOption, placeKey } from "./folderTree";

type SelectProps = {
  id: string;
  options: readonly PlaceOption[];
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (option: PlaceOption) => void;
};

/** The Folder field of Add document: every category and folder, folders indented under their parent. */
export function PlaceSelect({ id, options, value, error, disabled, onChange }: SelectProps) {
  return (
    <>
      <Label htmlFor={id}>{t("documents.add.folder")}</Label>
      <select
        id={id}
        className="h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50 aria-invalid:border-destructive"
        value={value}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint ${id}-error`}
        onChange={(event) => {
          const chosen = options.find((option) => placeKey(option) === event.target.value);
          if (chosen) onChange(chosen);
        }}
      >
        {value === "" && <option value="" hidden />}
        {options.map((option) => (
          <option key={placeKey(option)} value={placeKey(option)}>
            {`${"\u00a0\u00a0\u00a0".repeat(option.depth)}${option.name}`}
          </option>
        ))}
      </select>
      <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
        {t("documents.add.folderHint")}
      </p>
      {error && (
        <div role="alert">
          <FieldError id={`${id}-error`} message={error} />
        </div>
      )}
    </>
  );
}

type PickerProps = {
  /** The radio group's accessible name. */
  label: string;
  options: readonly PlaceOption[];
  value: string;
  /** Where the moved item is now, marked "Current folder". */
  current: string;
  /** Places it may not go, such as a folder's own subfolders. */
  disabled?: ReadonlySet<string>;
  onChange: (option: PlaceOption) => void;
};

/** The tree of Move to…: each category and its folders, one to pick, the current one marked. */
export function PlacePicker({ label, options, value, current, disabled, onChange }: PickerProps) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex max-h-72 flex-col overflow-y-auto rounded-lg border border-border py-1"
    >
      {options.map((option) => {
        const key = placeKey(option);
        const off = disabled?.has(key) ?? false;
        return (
          <label
            key={key}
            style={{ paddingLeft: `${0.75 + option.depth * 1.25}rem` }}
            className={`flex items-center gap-2 py-1.5 pr-3 text-sm has-checked:bg-brand-soft/50 has-focus-visible:ring-2 has-focus-visible:ring-ring ${off ? "text-muted-foreground" : "cursor-pointer hover:bg-row-hover"}`}
          >
            <input
              type="radio"
              name={label}
              value={key}
              checked={value === key}
              disabled={off}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            <Folder aria-hidden size={16} className="shrink-0 text-muted-foreground" />
            <span className={`min-w-0 flex-1 truncate ${option.depth === 0 ? "font-medium" : ""}`}>
              {option.name}
            </span>
            {key === current && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {t("documents.move.current")}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
