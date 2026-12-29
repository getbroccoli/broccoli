import { CarryOverFields } from "./CarryOverFields";
import type { PolicyRulesValues } from "./carryOverValues";
import { TimeOffRulesFields } from "./TimeOffRulesFields";
import { t } from "../i18n";

type Props<Values extends PolicyRulesValues> = {
  draft: Values;
  onChange: (draft: Values) => void;
};

/** A time off type's rules opened in place: how it counts, the allowance, what carries over and the leave year. */
export function RulesEditor<Values extends PolicyRulesValues>({ draft, onChange }: Props<Values>) {
  return (
    <div className="flex flex-col gap-5">
      <TimeOffRulesFields values={draft} onChange={onChange} />
      {draft.balance === "BALANCE_FROM_ALLOWANCE" && (
        <CarryOverFields values={draft} onChange={onChange} />
      )}

      {draft.balance !== "NO_BALANCE" && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">{t("terms.edit.rules.leaveYear")}</span>
          <span className="text-sm">{t("terms.edit.rules.leaveYearValue")}</span>
        </div>
      )}
    </div>
  );
}
