import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { Input, Label, Textarea } from "@broccoli/web-sdk/ui";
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
  return (
    <div className="grid gap-4">
      {inputs.map(({ name, label, kind, required }) => {
        const id = `record-form-${name}`;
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
              <Textarea {...common} rows={5} />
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
