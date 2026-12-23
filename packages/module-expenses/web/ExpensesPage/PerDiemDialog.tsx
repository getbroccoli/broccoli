import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { CreatePerDiemDocument, MyExpensesDocument } from "../__generated__/graphql";
import { invalidPerDiemTimes, saveFailureText } from "../expenseText";
import { t } from "../i18n";
import { PerDiemForm } from "../PerDiemPage/PerDiemForm";
import { NEW_PER_DIEM, perDiemInput } from "../PerDiemPage/perDiemValues";

import { NewExpenseDialog } from "./NewExpenseDialog";

/** New per diem trip; closing with valid times keeps it as a draft. */
export function PerDiemDialog({ onClose }: { onClose: () => void }) {
  const [changed, setChanged] = useState(false);
  const [create, { loading, error, payloadError, reset }] = usePayloadMutation(
    CreatePerDiemDocument,
    {
      refetch: [MyExpensesDocument],
    },
  );
  const invalidTimes = invalidPerDiemTimes(payloadError);
  const failure = saveFailureText(payloadError) ?? error?.message;
  return (
    <NewExpenseDialog
      title={t("perDiem.new")}
      wide
      drafted={false}
      changed={changed}
      invalid={changed && invalidTimes}
      note={changed && !failure ? t("newExpense.closeKeeps") : t("newExpense.nothingSaved")}
      saving={loading}
      onClose={onClose}
    >
      {({ formId, save }) => (
        <PerDiemForm
          formId={formId}
          initial={NEW_PER_DIEM}
          locked={false}
          saving={loading}
          failure={failure}
          invalidTimes={invalidTimes}
          onDirtyChange={(dirty, values) => {
            setChanged(dirty);
            if (payloadError?.__typename !== "InvalidInputError") return;
            if (!invalidTimes || !dirty || (values.leaveAt && values.returnAt)) reset();
          }}
          onSave={(values) =>
            save(
              async () => (await create({ variables: { input: perDiemInput(values) } })).expense,
            ).catch(() => undefined)
          }
        />
      )}
    </NewExpenseDialog>
  );
}
