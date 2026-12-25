import { useEffect, useRef, useState } from "react";
import { useViewer } from "@getbroccoli/web-sdk/people";
import { Button } from "@getbroccoli/web-sdk/ui";

import type { BulkChange } from "../../src/domain";
import type { BulkChangeQuery } from "../__generated__/graphql";
import { type LeftOutAsset, previewOf } from "../bulkChange";
import { t } from "../i18n";
import { useBack } from "../useBack";

import { ChangeFields } from "./ChangeFields";
import { type ChangeValues, NO_LOCATION } from "./changeValues";
import { PreviewCounts, PreviewLists } from "./Preview";
import { useBulkChange } from "./useBulkChange";

type Props = {
  change: BulkChange;
  assets: BulkChangeQuery["recordsByIds"];
  locations: BulkChangeQuery["locations"];
  onDone: (message: string) => void;
};

/** What to change, how many assets it reaches and which it leaves out, and the button that does it. */
export function ChangeForm({ change, assets, locations, onDone }: Props) {
  const [values, setValues] = useState<ChangeValues>({});
  const { submit, forgetErrors, errors, failure, loading } = useBulkChange(change, assets, onDone);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  const back = useBack();
  const viewer = useViewer();
  const { changing, leftOut } = previewOf(change, assets, {
    employeeId: viewer.employee?.id,
    location: values.location === NO_LOCATION ? null : values.location,
  });
  // Another location may still move some; no field changes who holds an asset.
  if (change !== "setLocation" && changing.length === 0) {
    return <NothingToChange change={change} leftOut={leftOut} onBack={back} />;
  }
  return (
    <form
      ref={form}
      noValidate
      // The second row takes the lists' extra height, so the buttons stay under the fields.
      className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(values);
      }}
    >
      <div className="flex min-w-0 flex-col gap-5">
        <ChangeFields
          change={change}
          values={values}
          errors={errors}
          locations={locations}
          onChange={(changed) => {
            forgetErrors();
            setValues({ ...values, ...changed });
          }}
        />
        <PreviewCounts change={change} changing={changing.length} leftOut={leftOut} />
      </div>
      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <PreviewLists changing={changing} leftOut={leftOut} />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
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
    </form>
  );
}

function NothingToChange({
  change,
  leftOut,
  onBack,
}: {
  change: Exclude<BulkChange, "setLocation">;
  leftOut: LeftOutAsset[];
  onBack: () => void;
}) {
  return (
    <div className="flex max-w-xl flex-col items-start gap-6">
      <p role="status" className="text-sm">
        {t(`bulk.nothing.${change}`)}
      </p>
      <div className="w-full">
        <PreviewLists changing={[]} leftOut={leftOut} />
      </div>
      <Button type="button" variant="outline" autoFocus onClick={onBack}>
        {t("bulk.back")}
      </Button>
    </div>
  );
}
