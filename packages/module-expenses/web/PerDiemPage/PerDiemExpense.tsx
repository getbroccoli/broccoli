import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { DiscardPrompt } from "@getbroccoli/web-sdk/ui";

import { type ExpensePartsFragment, UpdatePerDiemDocument } from "../__generated__/graphql";
import { BackLink } from "../BackLink";
import { ExpenseActions } from "../ExpensePage/ExpenseActions";
import { ExpenseClaimState } from "../ExpensePage/ExpenseClaimState";
import { ExpenseLayoutHeader } from "../ExpensePage/ExpenseLayout";
import { isClaimable, lockedReason } from "../ExpensePage/lockedReason";
import { FieldProblems } from "../fieldProblem";
import { t } from "../i18n";
import { SaveNote } from "../SaveNote";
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
  const claimable = isClaimable(expense);
  const locked = lockedReason(expense, useViewer().employee?.id);
  const autosave = useAutosave({
    stored: perDiemValuesOf(expense),
    rules: perDiemAutosave,
    save: async (values) => {
      const input = { id: expense.id, ...perDiemInput(values) };
      const { expense: saved } = await update({ variables: { input } });
      return saved?.perDiem ? perDiemValuesOf({ ...saved, perDiem: saved.perDiem }) : values;
    },
  });

  return (
    <>
      <DiscardPrompt unsaved={autosave.unsaved} saving={autosave.keepsOnLeaving} />
      <ExpenseLayoutHeader
        back={<BackLink kind="expenses" employeeId={expense.employeeId} />}
        title={expense.description ?? t("perDiem.new")}
        subtitle={<ExpenseClaimState expense={expense} />}
        note={!locked && <SaveNote save={autosave} />}
        actions={claimable && <ExpenseActions expense={expense} claimBlocked={autosave.unsaved} />}
      />
      {expense.warnings.length > 0 && (
        <div className="mb-6">
          <WarningChips warnings={expense.warnings} />
        </div>
      )}
      <div {...autosave.fieldEvents}>
        <FieldProblems value={autosave.problems}>
          <PerDiemFields
            values={autosave.values}
            onChange={autosave.change}
            disabled={!!locked}
            expenseId={expense.id}
            stored={locked ? { lines: expense.lines, total: expense.total } : undefined}
          >
            {locked && <p className="text-sm text-muted-foreground">{locked}</p>}
          </PerDiemFields>
        </FieldProblems>
      </div>
    </>
  );
}
