import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { CreateMileageDocument, MyExpensesDocument } from "../__generated__/graphql";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";
import { MileageForm } from "../MileagePage/MileageScreen";
import { mileageInput, newMileageValues } from "../MileagePage/mileageValues";

import { NewExpenseDialog } from "./NewExpenseDialog";

/** New mileage journey; closing with a valid journey keeps it as a draft. */
export function MileageDialog({ onClose }: { onClose: () => void }) {
  const [changed, setChanged] = useState(false);
  const [initial] = useState(newMileageValues);
  const [create, { loading, error, payloadError }] = usePayloadMutation(CreateMileageDocument, {
    refetch: [MyExpensesDocument],
  });
  return (
    <NewExpenseDialog
      title={t("expenses.newMileage")}
      wide
      drafted={false}
      changed={changed}
      note={changed ? t("newExpense.closeKeeps") : t("newExpense.nothingSaved")}
      saving={loading}
      onClose={onClose}
    >
      {({ formId, save }) => (
        <MileageForm
          formId={formId}
          initial={initial}
          expenseId={null}
          claimed={false}
          locked={false}
          stored={[]}
          storedTotal={null}
          saving={loading}
          failure={saveFailureText(payloadError) ?? error?.message}
          onDirtyChange={setChanged}
          onSave={(values) =>
            save(
              async () => (await create({ variables: { input: mileageInput(values) } })).expense,
            ).catch(() => undefined)
          }
        />
      )}
    </NewExpenseDialog>
  );
}
