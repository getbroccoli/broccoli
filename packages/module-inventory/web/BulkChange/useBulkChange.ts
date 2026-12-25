import { useState } from "react";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import type { BulkChange } from "../../src/domain";
import { CallInventoryPageActionDocument } from "../__generated__/graphql";
import { forgetAssets } from "../cache";
import { t } from "../i18n";
import { actionMessage } from "../Settings/actionMessage";

import {
  type ChangeValues,
  type FieldErrors,
  missingFields,
  paramsOf,
  refusedFields,
} from "./changeValues";

const ACTIONS = {
  handOut: "inventory.handOutAssets",
  takeBack: "inventory.takeBackAssets",
  setLocation: "inventory.setAssetsLocation",
} as const satisfies Record<BulkChange, string>;

/** Submits the change for these assets, keeping what was refused on its field or for the whole form. */
export function useBulkChange(
  change: BulkChange,
  assets: readonly { id: string }[],
  onDone: (message: string) => void,
) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string>();
  const [call, { loading }] = usePayloadMutation(CallInventoryPageActionDocument);
  const cache = useCache();
  const forgetErrors = () => {
    setErrors({});
    setFailure(undefined);
  };

  const submit = async (values: ChangeValues) => {
    if (loading) return;
    forgetErrors();
    const missing = missingFields(change, values);
    if (missing.length > 0) {
      setErrors(Object.fromEntries(missing.map((field) => [field, t("bulk.missing")])));
      return;
    }
    try {
      const valuesJson = { assetIds: assets.map(({ id }) => id), ...paramsOf(change, values) };
      const called = await call({ variables: { input: { action: ACTIONS[change], valuesJson } } });
      forgetAssets(cache);
      onDone((called.resultJson as { message: string }).message);
    } catch (error) {
      const refused = refusedFields(error);
      if (Object.keys(refused).length > 0) setErrors(refused);
      else setFailure(actionMessage(error, t("bulk.failed")));
    }
  };

  return { submit, forgetErrors, errors, failure, loading };
}
