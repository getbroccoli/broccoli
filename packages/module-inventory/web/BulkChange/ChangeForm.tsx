import { type FormEvent, useState } from "react";
import { useCache, usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { BulkChange } from "../../src/domain";
import { type BulkChangeQuery, CallInventoryPageActionDocument } from "../__generated__/graphql";
import { previewOf } from "../bulkChange";
import { forgetAssets } from "../cache";
import { t } from "../i18n";
import { actionMessage } from "../Settings/actionMessage";
import { useBack } from "../useBack";

import { ChangeFields } from "./ChangeFields";
import { type ChangeValues, NO_LOCATION, paramsOf } from "./changeValues";
import { PreviewCounts, PreviewLists } from "./Preview";

const ACTIONS = {
  handOut: "inventory.handOutAssets",
  takeBack: "inventory.takeBackAssets",
  setLocation: "inventory.setAssetsLocation",
} as const satisfies Record<BulkChange, string>;

type Props = {
  change: BulkChange;
  assets: BulkChangeQuery["recordsByIds"];
  locations: BulkChangeQuery["locations"];
  onDone: (message: string) => void;
};

/** What to change, how many assets it reaches and which it leaves out, and the button that does it. */
export function ChangeForm({ change, assets, locations, onDone }: Props) {
  const [values, setValues] = useState<ChangeValues>({});
  const [failure, setFailure] = useState<string>();
  const [call, { loading }] = usePayloadMutation(CallInventoryPageActionDocument);
  const cache = useCache();
  const back = useBack();
  const viewer = useViewer();
  const { changing, leftOut } = previewOf(change, assets, {
    employeeId: viewer.employee?.id,
    location: values.location === NO_LOCATION ? null : values.location,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;
    if (change === "handOut" && !values.holder) return setFailure(t("bulk.holder.missing"));
    setFailure(undefined);
    try {
      const valuesJson = { assetIds: assets.map(({ id }) => id), ...paramsOf(change, values) };
      const called = await call({ variables: { input: { action: ACTIONS[change], valuesJson } } });
      forgetAssets(cache);
      onDone((called.resultJson as { message: string }).message);
    } catch (error) {
      setFailure(actionMessage(error, t("bulk.failed")));
    }
  };

  return (
    <form
      className="flex flex-col gap-8 lg:flex-row lg:items-start"
      onSubmit={(event) => void submit(event)}
    >
      <div className="flex w-full flex-col gap-5 lg:max-w-md">
        <ChangeFields
          change={change}
          values={values}
          locations={locations}
          onChange={(changed) => {
            setFailure(undefined);
            setValues({ ...values, ...changed });
          }}
        />
        <PreviewCounts change={change} changing={changing.length} leftOut={leftOut} />
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {failure}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" disabled={loading || changing.length === 0}>
            {t(`bulk.submit.${change}`)}
          </Button>
          <Button type="button" variant="outline" onClick={back}>
            {t("bulk.cancel")}
          </Button>
        </div>
      </div>
      <PreviewLists changing={changing} leftOut={leftOut} />
    </form>
  );
}
