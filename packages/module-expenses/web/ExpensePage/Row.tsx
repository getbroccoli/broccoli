import { Label } from "@getbroccoli/web-sdk/ui";
import type { ReactNode } from "react";

import type { ExpenseReceiptHighlightField } from "../__generated__/graphql";

type Props = {
  id: string;
  label: string;
  field?: ExpenseReceiptHighlightField;
  children: ReactNode;
};

/**
 * A field's label beside its value on wide screens, above it on a phone. `field` names its box on
 * the receipt, so focusing the field can show where it was read.
 */
export function Row({ id, label, field, children }: Props) {
  return (
    <div data-receipt-field={field} className="grid gap-1.5 sm:grid-cols-[9rem_1fr] sm:items-start">
      <Label htmlFor={id} className="text-muted-foreground sm:pt-2">
        {label}
      </Label>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
    </div>
  );
}
