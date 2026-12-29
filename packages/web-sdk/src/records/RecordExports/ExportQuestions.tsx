import { useId } from "react";

import { t } from "../../copy";
import { DatePicker, Label } from "../../ui";
import type { RecordExportFormat } from "./exportSelection";

type Props = {
  formats: readonly RecordExportFormat[];
  format: RecordExportFormat;
  answers: Readonly<Record<string, string>>;
  disabled: boolean;
  onFormatChange: (name: string) => void;
  onAnswer: (name: string, value: string) => void;
};

/** The format to export in, and what that format asks before it can make a file. */
export function ExportQuestions({
  formats,
  format,
  answers,
  disabled,
  onFormatChange,
  onAnswer,
}: Props) {
  const id = useId();
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{t("exports.format")}</Label>
        <select
          id={id}
          className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          value={format.name}
          disabled={disabled}
          onChange={(event) => onFormatChange(event.target.value)}
        >
          {formats.map(({ name, label }) => (
            <option key={name} value={name}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {format.inputs.map(({ name, label }) => (
        <div key={name} className="flex flex-col gap-2">
          <Label htmlFor={`${id}-${name}`}>{label}</Label>
          <div className="flex h-9 *:h-full">
            <DatePicker
              id={`${id}-${name}`}
              value={answers[name] ?? ""}
              placeholder={t("exports.chooseDate")}
              disabled={disabled}
              onChange={(value) => onAnswer(name, value)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
