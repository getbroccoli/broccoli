import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";

import { type ExpensePartsFragment, UpdatePerDiemDocument } from "../__generated__/graphql";
import { AutosavedExpense } from "../ExpensePage/AutosavedExpense";
import { lockedReason } from "../ExpensePage/lockedReason";
import { t } from "../i18n";
import { useAutosave } from "../useAutosave";
import { WarningChips } from "../WarningChips";

import { perDiemAutosave } from "./perDiemAutosave";
import { PerDiemFields } from "./PerDiemFields";
import { perDiemInput, perDiemValuesOf } from "./perDiemValues";

type Props = {
  expense: ExpensePartsFragment & { perDiem: NonNullable<ExpensePartsFragment["perDiem"]> };
};

/** A saved per diem trip: its changes save by themselves until it is claimed; then deleted or claimed. */
export function PerDiemExpense({ expense }: Props) {
  const [update] = usePayloadMutation(UpdatePerDiemDocument);
  const locked = lockedReason(expense, useViewer().employee?.id);
  const autosave = useAutosave({
    expense,
    stored: perDiemValuesOf(expense),
    rules: perDiemAutosave,
    locked: !!locked,
    save: async (values) => {
      const input = { id: expense.id, ...perDiemInput(values) };
      const { expense: saved } = await update({ variables: { input } });
      return saved?.perDiem ? perDiemValuesOf({ ...saved, perDiem: saved.perDiem }) : values;
    },
  });

  return (
    <AutosavedExpense
      expense={expense}
      title={expense.description ?? t("perDiem.new")}
      locked={locked}
      autosave={autosave}
    >
      {expense.warnings.length > 0 && (
        <div className="mb-6">
          <WarningChips warnings={expense.warnings} />
        </div>
      )}
      <PerDiemFields
        values={autosave.values}
        onChange={autosave.change}
        disabled={!!locked}
        expenseId={expense.id}
        stored={locked ? { lines: expense.lines, total: expense.total } : undefined}
      >
        {locked && <p className="text-sm text-muted-foreground">{locked}</p>}
      </PerDiemFields>
    </AutosavedExpense>
  );
}
