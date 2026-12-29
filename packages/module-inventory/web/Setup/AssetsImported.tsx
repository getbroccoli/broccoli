import { t } from "../i18n";

import { counted } from "./counted";
import { DoneStep } from "./DoneStep";
import { OtherWay } from "./OtherWay";

type Props = {
  assets: number;
  /** The models that came with them; 0 until they are counted. */
  models: number;
  onPickModels: () => void;
};

/** Done, after an import. */
export function AssetsImported({ assets, models, onPickModels }: Props) {
  return (
    <DoneStep
      steps={[]}
      title={counted("inventorySetup.done.assets", assets)}
      text={
        models > 0
          ? counted("inventorySetup.done.assets.models", models)
          : counted("inventorySetup.done.assets.text", assets)
      }
      canAddAssets
    >
      <OtherWay
        title={t("inventorySetup.done.common.title")}
        text={t("inventorySetup.done.common.text")}
        action={t("inventorySetup.common.title")}
        onOpen={onPickModels}
      />
    </DoneStep>
  );
}
