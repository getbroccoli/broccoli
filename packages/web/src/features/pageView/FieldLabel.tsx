import { cn, Label } from "@getbroccoli/web-sdk/ui";
import { use } from "react";

import { LabelHidden } from "./labelHidden";

type Props = {
  /** The control the label names, whose id the hint follows. */
  htmlFor: string;
  label: string;
  /** A line under the label saying what to put in the field. */
  hint?: string;
};

/** A field's label, then the hint that says how to fill it. */
export function FieldLabel({ htmlFor, label, hint }: Props) {
  const hidden = use(LabelHidden);
  return (
    <div className={cn("grid min-w-0 gap-0.5 wrap-anywhere", hidden && "sr-only")}>
      <Label id={`${htmlFor}-label`} htmlFor={htmlFor}>
        {label}
      </Label>
      {hint && (
        <p id={`${htmlFor}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
