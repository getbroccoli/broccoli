import { FieldError, Input, OptionCard, Switch } from "@getbroccoli/web-sdk/ui";

import { type MessageKey, t } from "../i18n";
import { carriesOverUkLimit, carryOverError, type PolicyRulesValues } from "./carryOverValues";
import { DayOfYearField } from "./DayOfYearField";

type Props<Values extends PolicyRulesValues> = {
  values: Values;
  onChange: (values: Values) => void;
};

/** What happens to days left when the leave year ends, and until when they can be used. */
export function CarryOverFields<Values extends PolicyRulesValues>({
  values,
  onChange,
}: Props<Values>) {
  const { carryOver } = values;
  const change = (part: Partial<typeof carryOver>) =>
    onChange({ ...values, carryOver: { ...carryOver, ...part } });
  const error = carryOverError(values);
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{t("terms.edit.carryOver.title")}</legend>
        {KINDS.map(({ kind, title, hint }) => (
          <OptionCard
            key={kind}
            name="carry-over"
            value={kind}
            selected={carryOver.kind}
            onSelect={(value) => change({ kind: value })}
            title={t(title)}
            hint={t(hint)}
          />
        ))}
      </fieldset>
      {carryOver.kind === "UP_TO" && (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t("terms.edit.carryOver.most")}</span>
          <span className="flex flex-wrap items-center gap-2.5">
            <Input
              value={carryOver.days}
              inputMode="decimal"
              className="w-24 font-semibold"
              aria-invalid={Boolean(error)}
              aria-describedby="carry-over-days-error"
              onChange={(event) => change({ days: event.target.value })}
            />
            <span className="text-sm">{t("terms.edit.carryOver.unit")}</span>
          </span>
          <FieldError id="carry-over-days-error" message={error} />
        </label>
      )}
      {carriesOverUkLimit(values) && (
        <p role="status" className="text-[13px] text-amber-900">
          {t("terms.edit.carryOver.ukLimit")}
        </p>
      )}
      {carryOver.kind !== "NONE" && (
        <div className="flex items-start gap-3">
          <Switch
            className="mt-0.5"
            checked={carryOver.useBy !== null}
            aria-labelledby="carry-over-expires"
            onCheckedChange={(expires) => change({ useBy: expires ? { month: 3, day: 31 } : null })}
          />
          <div className="flex flex-col gap-2">
            <div>
              <p id="carry-over-expires" className="text-sm font-semibold">
                {t("terms.edit.carryOver.expires")}
              </p>
              <p className="text-[13px] text-muted-foreground">
                {t(
                  carryOver.useBy
                    ? "terms.edit.carryOver.expiresHint"
                    : "terms.edit.carryOver.staysHint",
                )}
              </p>
            </div>
            {carryOver.useBy && (
              <DayOfYearField value={carryOver.useBy} onChange={(useBy) => change({ useBy })} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

const KINDS: {
  kind: PolicyRulesValues["carryOver"]["kind"];
  title: MessageKey;
  hint: MessageKey;
}[] = [
  { kind: "NONE", title: "terms.edit.carryOver.none", hint: "terms.edit.carryOver.noneHint" },
  { kind: "UP_TO", title: "terms.edit.carryOver.upTo", hint: "terms.edit.carryOver.upToHint" },
  {
    kind: "NO_LIMIT",
    title: "terms.edit.carryOver.noLimit",
    hint: "terms.edit.carryOver.noLimitHint",
  },
];
