import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";

import { type ExpensePartsFragment, UpdateMileageDocument } from "../__generated__/graphql";
import { AutosavedExpense } from "../ExpensePage/AutosavedExpense";
import { isClaimable, lockedReason } from "../ExpensePage/lockedReason";
import { t } from "../i18n";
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
  const locked = lockedReason(expense, useViewer().employee?.id);
  const autosave = useAutosave({
    expense,
    stored: storedJourney(expense),
    rules: mileageAutosave,
    locked: !!locked,
    save: async (values) => {
      const input = { id: expense.id, ...mileageInput(values) };
      const { expense: saved } = await update({ variables: { input } });
      return saved?.mileage ? storedJourney({ ...saved, mileage: saved.mileage }) : values;
    },
  });

  return (
    <AutosavedExpense
      expense={expense}
      title={mileageTitle(autosave.values)}
      locked={locked}
      autosave={autosave}
    >
      <MileageScreen
        values={autosave.values}
        onChange={autosave.change}
        disabled={!!locked}
        expenseId={expense.id}
        claimed={!isClaimable(expense)}
        stored={expense.lines}
        storedTotal={expense.total}
        warnings={expense.warnings}
      >
        {locked && <p className="text-sm text-muted-foreground">{locked}</p>}
      </MileageScreen>
    </AutosavedExpense>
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
