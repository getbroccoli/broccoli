import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { use, useId } from "react";
import { DatePicker, FieldError, Input } from "@getbroccoli/web-sdk/ui";
import { type InputFormProps, MAX_INPUT_LENGTHS } from "@getbroccoli/web-sdk/pages";

import { t } from "@/i18n";

import { fieldErrorText } from "./fieldErrorText";
import { describedByOf } from "./describedByOf";
import { FieldLabel } from "./FieldLabel";
import { PageCall } from "./pageCall";
import { useFieldErrors } from "./useFieldErrors";

/** Each input's text, as the form writes it into its state. */
type FormValues = Record<string, string>;

type Props = Pick<InputFormProps, "inputs"> & { state?: FormValues };

/**
 * A form of inputs that reads no record, each writing `<state>/<name>`: what a public page asks a
 * visitor. It saves nothing itself; the server checks each value against its kind when the step's
 * result comes.
 */
export function InputFormPart({ element, bindings }: ComponentRenderProps<Props>) {
  const { inputs, state } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const { errorOf, markChanged } = useFieldErrors(use(PageCall).fieldErrors);
  // Per form, so two forms on a page with an input of the same name keep their labels apart.
  const formId = useId();
  const edit = (name: string, value: string) => {
    markChanged(name);
    setForm({ ...form, [name]: value });
  };
  return (
    <div className="grid gap-4">
      {inputs.map(({ name, label, kind, hint, required }) => {
        const id = `${formId}-${name}`;
        const value = form?.[name] ?? "";
        const error = errorOf(name);
        const message = error && fieldErrorText(error, { choice: false, value });
        const common = {
          id,
          name,
          required,
          maxLength: MAX_INPUT_LENGTHS[kind],
          value,
          "aria-invalid": message !== undefined,
          "aria-describedby": describedByOf(id, hint, message),
          onChange: (event: { target: { value: string } }) => edit(name, event.target.value),
        };
        const control =
          kind === "date" ? (
            <DatePicker
              id={id}
              value={value}
              onChange={(value) => edit(name, value)}
              placeholder={t("processes.form.pickDate")}
              aria-label={label}
              aria-describedby={describedByOf(id, hint, message)}
              aria-invalid={message !== undefined}
            />
          ) : kind === "long_text" ? (
            <textarea {...common} rows={5} className={TEXTAREA_CLASSES} />
          ) : (
            <Input
              {...common}
              type={kind === "email" ? "email" : "text"}
              autoComplete={kind === "email" ? "email" : undefined}
            />
          );
        return (
          <div key={name} className="grid gap-1.5">
            <FieldLabel htmlFor={id} label={label} hint={hint} />
            {/* Long text fills the form; every other input stays short from `sm` up. */}
            {kind === "long_text" ? control : <div className="sm:max-w-sm">{control}</div>}
            <FieldError id={`${id}-error`} message={message} />
          </div>
        );
      })}
    </div>
  );
}

/** The UI kit's input look, for the one long text box pages have. */
const TEXTAREA_CLASSES =
  "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80";
