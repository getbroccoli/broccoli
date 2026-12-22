import type { ReactNode } from "react";
import { Label } from "@getbroccoli/web-sdk/ui";

type Props = {
  name: string;
  label: string;
  /** Why the server refused the value. */
  error?: string;
  /** The field's control, which takes these attributes. */
  children: (control: {
    id: string;
    name: string;
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  }) => ReactNode;
};

/** A labelled control of the Add person dialog, with its refusal below. */
export function AddPersonField({ name, label, error, children }: Props) {
  const id = `add-person-${name}`;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        name,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error ? `${id}-error` : undefined,
      })}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
