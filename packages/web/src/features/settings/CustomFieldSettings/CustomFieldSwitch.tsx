import { Switch, cn } from "@getbroccoli/web-sdk/ui";

type Props = {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  /** Inline, without its own sub-line, inside an option's row. */
  compact?: boolean;
};

/** A switch with what it does beside it. */
export function SwitchRow({ id, label, hint, checked, disabled, onChange, compact }: Props) {
  return (
    <div className={cn("flex gap-3", compact && "items-center gap-2")}>
      <Switch
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onCheckedChange={(next) => onChange(next)}
      />
      <div className="flex flex-col gap-0.5">
        <span id={`${id}-label`} className={cn("text-sm", compact ? "sr-only" : "font-medium")}>
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="text-[13px] text-muted-foreground">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}
