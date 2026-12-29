import { DatePicker, Input } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

type Props = {
  id: string;
  label: string;
  /** "YYYY-MM-DDTHH:MM" in company time, or "" until both parts are set. */
  value: string;
  fromDate?: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
};

/** The app's date picker beside a time field, kept as one local date-time. */
export function DateTimeField({ id, label, value, fromDate, disabled, invalid, onChange }: Props) {
  const [date = "", time = ""] = value.split("T");
  // A date alone gets a working-day start, so the quote shows before a time is typed.
  const join = (nextDate: string, nextTime: string) =>
    onChange(nextDate ? `${nextDate}T${nextTime || "09:00"}` : "");
  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1 [&>button]:w-full">
        <DatePicker
          id={id}
          aria-label={label}
          aria-invalid={invalid}
          value={date}
          placeholder={t("expense.pickDate")}
          fromDate={fromDate}
          disabled={disabled}
          onChange={(next) => join(next, time)}
        />
      </div>
      <Input
        type="time"
        required
        aria-label={t("perDiem.time", { label })}
        className="w-32 shrink-0"
        value={time}
        disabled={disabled || !date}
        onChange={(event) => join(date, event.target.value)}
      />
    </div>
  );
}
