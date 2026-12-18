import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { toast } from "sonner";

import { CreateMileageDocument, MyExpensesDocument } from "../__generated__/graphql";
import { saveFailureText } from "../expenseText";
import { t } from "../i18n";

import { MileageScreen } from "./MileageScreen";
import { mileageInput, newMileageValues } from "./mileageValues";

/** Records a mileage journey. It can be claimed once it is saved. */
export function NewMileagePage() {
  const navigate = useNavigate();
  const [create, { loading, error, payloadError }] = usePayloadMutation(CreateMileageDocument, {
    refetch: [MyExpensesDocument],
  });

  return (
    <MileageScreen
      initial={newMileageValues()}
      expenseId={null}
      claimed={false}
      locked={false}
      claim={null}
      stored={[]}
      storedTotal={null}
      saving={loading}
      failure={saveFailureText(payloadError) ?? error?.message}
      onSave={async (values) => {
        try {
          const { expense } = await create({ variables: { input: mileageInput(values) } });
          toast(t("expense.saved"));
          if (expense) {
            void navigate({
              to: "/expenses/$expenseId",
              params: { expenseId: expense.id },
              replace: true,
            });
          }
        } catch {
          // The form shows the failure.
        }
      }}
    />
  );
}
