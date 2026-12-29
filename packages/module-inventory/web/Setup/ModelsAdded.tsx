import type { SetupStepView } from "@getbroccoli/web-sdk/setup";

import { t } from "../i18n";

import { counted } from "./counted";
import { DoneStep } from "./DoneStep";
import { OtherWay } from "./OtherWay";

type Props = {
  count: number;
  steps: SetupStepView[];
  canAddAssets: boolean;
  /** Undefined while the viewer may not import. */
  onImport: (() => void) | undefined;
};

/** Done, after common models. */
export function ModelsAdded({ count, steps, canAddAssets, onImport }: Props) {
  return (
    <DoneStep
      steps={steps}
      title={counted("inventorySetup.done.models", count)}
      text={counted("inventorySetup.done.models.text", count)}
      canAddAssets={canAddAssets}
    >
      {onImport && (
        <OtherWay
          title={t("inventorySetup.done.import.title")}
          text={t("inventorySetup.done.import.text")}
          action={t("inventorySetup.import.title")}
          onOpen={onImport}
        />
      )}
    </DoneStep>
  );
}
