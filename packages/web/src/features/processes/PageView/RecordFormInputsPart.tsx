import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useId } from "react";
import { Input, Label } from "@broccoli/web-sdk/ui";
import { MAX_INPUT_LENGTHS, type RecordFormInputKind } from "@broccoli/web-sdk/pages";

/** Each input's text, as the form writes it into its state. */
type FormValues = Record<string, string>;

type Props = {
  inputs: { name: string; label: string; kind: RecordFormInputKind; required?: boolean }[];
  state?: FormValues;
};

/**
 * A form of inputs that reads no record, each writing `<state>/<name>`: what a public page asks a
 * visitor. It saves nothing itself; the server checks each value against its kind when the step's
 * result comes.
 */
export function RecordFormInputsPart({ element, bindings }: ComponentRenderProps<Props>) {
  const { inputs, state } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  // Per form, so two forms on a page with an input of the same name keep their labels apart.
  const formId = useId();
  return (
    <div className="grid gap-4">
      {inputs.map(({ name, label, kind, required }) => {
        const id = `${formId}-${name}`;
        const common = {
          id,
          name,
          required,
          maxLength: MAX_INPUT_LENGTHS[kind],
          value: form?.[name] ?? "",
          onChange: (event: { target: { value: string } }) =>
            setForm({ ...form, [name]: event.target.value }),
        };
        return (
          <div key={name} className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            {kind === "long_text" ? (
              <textarea {...common} rows={5} className={TEXTAREA_CLASSES} />
            ) : (
              <Input
                {...common}
                type={kind === "email" ? "email" : "text"}
                autoComplete={kind === "email" ? "email" : undefined}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The UI kit's input look, for the one long text box pages have. */
const TEXTAREA_CLASSES =
  "flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80";
