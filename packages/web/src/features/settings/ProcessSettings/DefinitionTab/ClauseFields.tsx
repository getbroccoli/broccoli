import { t } from "@/i18n";

import { blankClause, type Clause, clauseWords, type DraftView } from "../definition";
import { CheckField, LinesField, RemoveButton, SelectField, WholeNumberField } from "../fields";

type Props = {
  clause: Clause;
  view: DraftView;
  onChange: (clause: Clause) => void;
  onRemove: () => void;
};

/** One condition: what to look at, how, and the values. */
export function ClauseFields({ clause, view, onChange, onRemove }: Props) {
  const field = view.fields.find(({ name }) => name === clause.field);
  const isNegated = clause.notIn !== undefined;
  const values = clause.in ?? clause.notIn ?? [];
  const changeValues = (next: (string | null)[]) =>
    onChange({ field: clause.field, [isNegated ? "notIn" : "in"]: next });
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="grid grid-cols-[1fr_auto] items-end gap-1">
        <SelectField
          label={t("processBuilder.condition.field")}
          value={clause.field}
          choices={view.fields.map(({ name, label }) => ({
            value: name,
            label: label || t("processBuilder.condition.unnamedField"),
          }))}
          onChange={(name) => onChange(blankClause(view.fields.find((one) => one.name === name)!))}
        />
        <RemoveButton name={clauseWords(clause, view)} onRemove={onRemove} />
      </div>
      {clause.withinDays !== undefined ? (
        <div className="flex items-center gap-2 text-sm">
          <span>{t("processBuilder.condition.soon")}</span>
          <WholeNumberField
            label={t("processBuilder.condition.days")}
            labelHidden
            value={clause.withinDays}
            min={1}
            onChange={(withinDays) => onChange({ ...clause, withinDays })}
          />
        </div>
      ) : (
        <>
          <SelectField
            label={t("processBuilder.condition.test")}
            labelHidden
            value={isNegated ? "not" : "is"}
            choices={[
              { value: "is", label: t("processBuilder.condition.is") },
              { value: "not", label: t("processBuilder.condition.not") },
            ]}
            onChange={(test) =>
              onChange({ field: clause.field, [test === "not" ? "notIn" : "in"]: values })
            }
          />
          {field && field.options.length > 0 ? (
            <fieldset className="flex flex-col">
              <legend className="sr-only">{t("processBuilder.condition.values")}</legend>
              {field.options.map(({ value, label }) => (
                <CheckField
                  key={value}
                  label={label}
                  checked={values.includes(value)}
                  onChange={(checked) =>
                    changeValues(
                      checked ? [...values, value] : values.filter((one) => one !== value),
                    )
                  }
                />
              ))}
            </fieldset>
          ) : (
            <LinesField
              label={t("processBuilder.condition.values")}
              lines={values.map((value) => value ?? "")}
              onChange={changeValues}
            />
          )}
        </>
      )}
    </div>
  );
}
