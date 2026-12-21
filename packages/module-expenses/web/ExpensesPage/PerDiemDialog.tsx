import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useState } from "react";

import { CreatePerDiemDocument, MyExpensesDocument } from "../__generated__/graphql";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";
import { PerDiemForm } from "../PerDiemPage/PerDiemForm";
import { NEW_PER_DIEM, perDiemInput } from "../PerDiemPage/perDiemValues";

import { NewExpenseDialog } from "./NewExpenseDialog";

/** New per diem trip; closing with valid times keeps it as a draft. */
export function PerDiemDialog({ onClose }: { onClose: () => void }) {
  const [changed, setChanged] = useState(false);
  const [create, { loading, error, payloadError }] = usePayloadMutation(CreatePerDiemDocument, {
    refetch: [MyExpensesDocument],
  });
  return (
    <NewExpenseDialog
      title={t("perDiem.new")}
      wide
      drafted={false}
      changed={changed}
      note={changed ? t("newExpense.closeKeeps") : t("newExpense.nothingSaved")}
      saving={loading}
      onClose={onClose}
    >
      {({ formId, save }) => (
        <PerDiemForm
          formId={formId}
          initial={NEW_PER_DIEM}
          locked={false}
          saving={loading}
          failure={saveFailureText(payloadError) ?? error?.message}
          onDirtyChange={setChanged}
          onSave={async (values) => {
            const input = perDiemInput(values);
            if (input) await save(() => create({ variables: { input } })).catch(() => undefined);
          }}
        />
      )}
    </NewExpenseDialog>
  );
}
