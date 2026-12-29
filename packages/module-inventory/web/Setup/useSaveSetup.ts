import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import { CallInventoryPageActionDocument } from "../__generated__/graphql";
import { forgetAssets, rememberSetupFinished } from "../cache";
import { t } from "../i18n";

/** Setup's two saves. Each finishes setup and answers null when it failed, with `failure` to show. */
export function useSaveSetup() {
  const cache = useCache();
  const [call, { loading, error, payloadError, reset }] = usePayloadMutation(
    CallInventoryPageActionDocument,
  );
  const save = async (action: string, valuesJson: object) => {
    const saved = await call({ variables: { input: { action, valuesJson } } }).catch(() => null);
    if (saved) rememberSetupFinished(cache);
    return saved;
  };
  return {
    /** Adds the common models of these names, and answers how many the company did not have. */
    async addModels(names: string[]): Promise<number | null> {
      const saved = await save("inventory.addCommonModels", { names });
      if (!saved) return null;
      forgetAssets(cache);
      return (saved.resultJson as { added: number }).added;
    },
    finish: () => save("inventory.finishSetup", {}),
    clearFailure: reset,
    saving: loading,
    failure: payloadError?.message ?? (error ? t("inventorySetup.saveFailed") : null),
  };
}
