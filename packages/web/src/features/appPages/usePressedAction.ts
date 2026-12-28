import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useCallback } from "react";

import { CallPageActionDocument, CreateRecordDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

/**
 * What a press may save through: the module's page action, or Broccoli's own create. One runs at a
 * time, so they share the refusal; each resolves with the result `then` and the toast read.
 */
export function usePressedAction() {
  const [call, called] = usePayloadMutation(CallPageActionDocument);
  const [create, created] = usePayloadMutation(CreateRecordDocument);
  const { reset: resetCall } = called;
  const { reset: resetCreate } = created;
  return {
    callAction: async ({ name, values }: Record<string, unknown>): Promise<unknown> => {
      const input = { action: String(name), valuesJson: values };
      return (await call({ variables: { input } })).resultJson;
    },
    createRecord: async ({ recordType, values }: Record<string, unknown>): Promise<unknown> => {
      // A form nothing was typed in has written no state yet.
      const input = { recordType: String(recordType), valuesJson: values ?? {} };
      const { record } = await create({ variables: { input } });
      if (!record) return { message: t("appPages.created") };
      const message = t("appPages.createdNamed", { title: record.title });
      return { ...(record.valuesJson as object), id: record.id, message };
    },
    payloadError: called.payloadError ?? created.payloadError,
    error: called.error ?? created.error,
    reset: useCallback(() => {
      resetCall();
      resetCreate();
    }, [resetCall, resetCreate]),
  };
}
