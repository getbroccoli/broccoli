import { Label } from "@getbroccoli/web-sdk/ui";
import { useId } from "react";

import { t } from "@/i18n";

import { TEXTAREA_CLASS } from "./fieldClass";

type Props = {
  label: string;
  lines: readonly string[];
  onChange: (lines: string[]) => void;
};

/** A list of short texts, one per line; empty lines go once the person leaves it. */
export function LinesField({ label, lines, onChange }: Props) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <textarea
        id={id}
        rows={Math.max(3, lines.length + 1)}
        value={lines.join("\n")}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value.split("\n"))}
        onBlur={() => {
          const tidied = lines.map((line) => line.trim()).filter(Boolean);
          // Only looking at the field changes nothing.
          if (tidied.join("\n") !== lines.join("\n")) onChange(tidied);
        }}
        className={TEXTAREA_CLASS}
      />
      <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">
        {t("processBuilder.onePerLine")}
      </p>
    </div>
  );
}
