import type { ComponentProps } from "react";
import { Input, Label } from "@getbroccoli/web-sdk/ui";

type Props = ComponentProps<typeof Input> & {
  name: string;
  label: string;
  /** Why the server refused the value. */
  error?: string;
};

/** A labelled input of the Add person dialog, with its refusal below. */
export function AddPersonField({ name, label, error, ...input }: Props) {
  const id = `add-person-${name}`;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
