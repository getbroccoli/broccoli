import { CaretDown, CaretUp, Plus, X } from "@phosphor-icons/react";
import { Button, Input } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { CustomFieldPill } from "./CustomFieldPill";
import { SwitchRow } from "./CustomFieldSwitch";
import type { CustomFieldOptionDraft } from "./customFieldDraft";

type OptionListProps = {
  options: readonly CustomFieldOptionDraft[];
  onChange: (options: CustomFieldOptionDraft[]) => void;
  saved: boolean;
  disabled: boolean;
  error: string | null;
};

/** A choice's options in picker order; a saved option turns inactive instead of leaving. */
export function OptionList({ options, onChange, saved, disabled, error }: OptionListProps) {
  const replace = (index: number, edits: Partial<CustomFieldOptionDraft>) =>
    onChange(options.map((option, at) => (at === index ? { ...option, ...edits } : option)));
  const move = (index: number, by: number) => {
    const moved = [...options];
    const [option] = moved.splice(index, 1);
    if (!option) return;
    moved.splice(index + by, 0, option);
    onChange(moved);
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{t("settings.customFields.options")}</p>
      <div className="overflow-hidden rounded-lg border border-border">
        {options.map((option, index) => (
          <OptionRow
            key={index}
            option={option}
            index={index}
            first={index === 0}
            last={index === options.length - 1}
            saved={saved}
            disabled={disabled}
            onReplace={(edits) => replace(index, edits)}
            onMove={(by) => move(index, by)}
            onRemove={() => onChange(options.filter((_, at) => at !== index))}
          />
        ))}
        <Button
          type="button"
          variant="ghost"
          className="w-full justify-start rounded-none text-[13px]"
          disabled={disabled}
          onClick={() => onChange([...options, { id: null, label: "", active: true }])}
        >
          <Plus />
          {t("settings.customFields.options.add")}
        </Button>
      </div>
      <p className="text-[13px] text-muted-foreground">{t("settings.customFields.options.hint")}</p>
      {error && <p className="text-[13px] text-destructive">{error}</p>}
    </div>
  );
}

type OptionRowProps = {
  option: CustomFieldOptionDraft;
  index: number;
  first: boolean;
  last: boolean;
  saved: boolean;
  disabled: boolean;
  onReplace: (edits: Partial<CustomFieldOptionDraft>) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
};

/** One option: its label, its place in the picker, and its activity once saved. */
function OptionRow({
  option,
  index,
  first,
  last,
  saved,
  disabled,
  onReplace,
  onMove,
  onRemove,
}: OptionRowProps) {
  return (
    <div className="flex items-center gap-2 border-b border-border px-2 py-1.5">
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={t("settings.customFields.options.moveUp", { label: optionLabel(option) })}
        disabled={disabled || first}
        onClick={() => onMove(-1)}
      >
        <CaretUp />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={t("settings.customFields.options.moveDown", { label: optionLabel(option) })}
        disabled={disabled || last}
        onClick={() => onMove(1)}
      >
        <CaretDown />
      </Button>
      <Input
        value={option.label}
        readOnly={disabled}
        aria-label={t("settings.customFields.options.option", { number: String(index + 1) })}
        onChange={(event) => onReplace({ label: event.target.value })}
      />
      {saved && option.id !== null && !option.active && (
        <CustomFieldPill variant="outline">{t("settings.customFields.inactive")}</CustomFieldPill>
      )}
      {saved && option.id !== null ? (
        <SwitchRow
          id={`custom-field-option-active-${index}`}
          label={t("settings.customFields.active")}
          checked={option.active}
          disabled={disabled}
          onChange={(active) => onReplace({ active })}
          compact
        />
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={t("settings.customFields.options.remove", { label: optionLabel(option) })}
          disabled={disabled}
          onClick={onRemove}
        >
          <X />
        </Button>
      )}
    </div>
  );
}

function optionLabel(option: CustomFieldOptionDraft): string {
  return option.label.trim() || t("settings.customFields.options.optionFallback");
}
