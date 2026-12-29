import { useState } from "react";
import { useRecordImportSheet } from "@getbroccoli/web-sdk/records";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import type { SetupStepView } from "@getbroccoli/web-sdk/setup";

import type { InventorySetupQuery } from "../__generated__/graphql";
import { t } from "../i18n";

import { AssetsImported } from "./AssetsImported";
import { ModelsAdded } from "./ModelsAdded";
import { PickModels } from "./PickModels";
import { NOTHING_CHOSEN } from "./setupChoices";
import { StartStep } from "./StartStep";
import { useSaveSetup } from "./useSaveSetup";

type Props = {
  setup: InventorySetupQuery;
  /** Common models are about to be picked. */
  onPick: () => void;
  /** An import has added assets and perhaps models. */
  onImported: () => void;
};

/** Where setup is. An import remembers the models there were, to say how many came with it. */
type Stage =
  | { name: "start" | "pick" }
  | { name: "modelsAdded"; count: number; steps: SetupStepView[] }
  | { name: "imported"; assets: number; modelsBefore: number };

/** Setup from the first choice to Done: an import, common models, or an empty Inventory. */
export function SetupWizard({ setup, onPick, onImported }: Props) {
  // Finishing changes the answer, and the page stays the one that opened until assets are imported.
  const [firstOpen, setFirstOpen] = useState(setup.appPage?.opensFirst != null);
  const [stage, setStage] = useState<Stage>({ name: "start" });
  const [choices, setChoices] = useState(NOTHING_CHOSEN);
  const save = useSaveSetup();
  const navigate = useNavigate();
  const models = setup.models.totalCount ?? 0;

  const importSheet = useRecordImportSheet({
    recordType: "inventory.Asset",
    onCreated: (assets) => {
      if (assets === 0) return;
      setFirstOpen(false);
      setStage({ name: "imported", assets, modelsBefore: models });
      onImported();
      void save.finish();
    },
  });
  const openInventory = () => void navigate({ href: "/inventory" });
  const startEmpty = async () => {
    if (await save.finish()) openInventory();
  };
  const pickModels = () => {
    onPick();
    setStage({ name: "pick" });
  };
  const leave = (className: string) => (
    <button
      type="button"
      className={className}
      disabled={save.saving}
      onClick={firstOpen ? () => void startEmpty() : openInventory}
    >
      {t(firstOpen ? "inventorySetup.empty.title" : "inventorySetup.cancel")}
    </button>
  );

  const page = () => {
    switch (stage.name) {
      case "start":
        return (
          <StartStep
            has={firstOpen ? undefined : { assets: setup.assets.totalCount ?? 0, models }}
            saving={save.saving}
            failure={save.failure}
            leave={leave}
            onImport={importSheet.open}
            onPickModels={pickModels}
            onStartEmpty={() => void startEmpty()}
          />
        );
      case "pick":
        return (
          <PickModels
            setup={setup}
            choices={choices}
            save={save}
            leave={leave}
            onChange={setChoices}
            onBack={() => setStage({ name: "start" })}
            onAdded={(count, steps) => setStage({ name: "modelsAdded", count, steps })}
          />
        );
      case "modelsAdded":
        return <ModelsAdded count={stage.count} steps={stage.steps} onImport={importSheet.open} />;
      case "imported":
        return (
          <AssetsImported
            assets={stage.assets}
            models={models - stage.modelsBefore}
            onPickModels={pickModels}
          />
        );
    }
  };
  return (
    <>
      {page()}
      {importSheet.sheet}
    </>
  );
}
