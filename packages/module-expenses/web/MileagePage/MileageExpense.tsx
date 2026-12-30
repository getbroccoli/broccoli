import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { DiscardPrompt } from "@getbroccoli/web-sdk/ui";

import { type ExpensePartsFragment, UpdateMileageDocument } from "../__generated__/graphql";
import { BackLink } from "../BackLink";
import { ExpenseActions } from "../ExpensePage/ExpenseActions";
import { ExpenseClaimState } from "../ExpensePage/ExpenseClaimState";
import { ExpenseLayoutHeader } from "../ExpensePage/ExpenseLayout";
import { isClaimable, lockedReason } from "../ExpensePage/lockedReason";
import { FieldProblems } from "../fieldProblem";
import { t } from "../i18n";
import { SaveNote } from "../SaveNote";
import { useAutosave } from "../useAutosave";

import { mileageAutosave } from "./mileageAutosave";
import { MileageScreen } from "./MileageScreen";
import { mileageInput, type MileageValues, mileageValuesOf } from "./mileageValues";

type Props = {
  expense: ExpensePartsFragment & {
    mileage: NonNullable<ExpensePartsFragment["mileage"]>;
  };
};

/** A saved mileage journey: its changes save by themselves until it is claimed; then deleted or claimed. */
export function MileageExpense({ expense }: Props) {
  const [update] = usePayloadMutation(UpdateMileageDocument);
  const claimable = isClaimable(expense);
  const locked = lockedReason(expense, useViewer().employee?.id);
  const autosave = useAutosave({
    stored: storedJourney(expense),
    rules: mileageAutosave,
    save: async (values) => {
      const input = { id: expense.id, ...mileageInput(values) };
      const { expense: saved } = await update({ variables: { input } });
      return saved?.mileage ? storedJourney({ ...saved, mileage: saved.mileage }) : values;
    },
  });

  return (
    <>
      <DiscardPrompt unsaved={autosave.unsaved} saving={autosave.keepsOnLeaving} />
      <ExpenseLayoutHeader
        back={<BackLink kind="expenses" employeeId={expense.employeeId} />}
        title={mileageTitle(autosave.values)}
        subtitle={<ExpenseClaimState expense={expense} />}
        note={!locked && <SaveNote save={autosave} />}
        actions={claimable && <ExpenseActions expense={expense} claimBlocked={autosave.unsaved} />}
      />
      <div {...autosave.fieldEvents}>
        <FieldProblems value={autosave.problems}>
          <MileageScreen
            values={autosave.values}
            onChange={autosave.change}
            disabled={!!locked}
            expenseId={expense.id}
            claimed={!claimable}
            stored={expense.lines}
            storedTotal={expense.total}
            warnings={expense.warnings}
          >
            {locked && <p className="text-sm text-muted-foreground">{locked}</p>}
          </MileageScreen>
        </FieldProblems>
      </div>
    </>
  );
}

function storedJourney(expense: Props["expense"]): MileageValues {
  return mileageValuesOf({ ...expense, spendDate: expense.spendDate ?? "" });
}

function mileageTitle(values: MileageValues): string {
  const origin = values.origin.trim();
  const destination = values.destination.trim();
  if (origin === "" || destination === "") return t("mileage.new");
  return t("mileage.route", { origin, destination });
}
