import { type ReactNode, useState } from "react";
import type { SetupStepView } from "@getbroccoli/web-sdk/setup";

import type { InventorySetupQuery } from "../__generated__/graphql";

import { CategoryStep } from "./CategoryStep";
import { ManufacturerStep } from "./ManufacturerStep";
import { ModelsStep } from "./ModelsStep";
import {
  manufacturerCategories,
  modelGroups,
  type SetupChoices,
  withCommonModels,
} from "./setupChoices";
import { type PickStep, stepBars } from "./setupStep";
import type { useSaveSetup } from "./useSaveSetup";

type Props = {
  setup: InventorySetupQuery;
  choices: SetupChoices;
  save: ReturnType<typeof useSaveSetup>;
  leave: (className: string) => ReactNode;
  onChange: (choices: SetupChoices) => void;
  onBack: () => void;
  /** The models are saved: how many were new, and the steps that led there. */
  onAdded: (count: number, steps: SetupStepView[]) => void;
};

/** Picks common models by category, then by manufacturer where a ticked category needs it. */
export function PickModels({ setup, choices, save, leave, onChange, onBack, onAdded }: Props) {
  const [step, setStep] = useState<PickStep>("category");
  const categories = withCommonModels(
    setup.categories.edges.map(({ node }) => ({ id: node.id, name: node.title })),
  );
  const byManufacturer = manufacturerCategories(categories, choices);
  const withManufacturer = choices.categories.length === 0 || byManufacturer.length > 0;
  const groups = modelGroups(categories, choices);
  const goTo = (next: PickStep) => {
    save.clearFailure();
    setStep(next);
  };
  const frame = {
    steps: stepBars(step, withManufacturer),
    failure: save.failure,
    choices,
    leave,
    onChange,
  };

  if (step === "category")
    return (
      <CategoryStep
        {...frame}
        categories={categories}
        onBack={onBack}
        onContinue={() => goTo(withManufacturer ? "manufacturer" : "models")}
      />
    );
  if (step === "manufacturer")
    return (
      <ManufacturerStep
        {...frame}
        categories={byManufacturer}
        canContinue={groups.length > 0}
        onBack={() => goTo("category")}
        onContinue={() => goTo("models")}
      />
    );
  return (
    <ModelsStep
      {...frame}
      groups={groups}
      takenNames={new Set(setup.models.edges.map(({ node }) => node.title.toLowerCase()))}
      saving={save.saving}
      onBack={() => goTo(withManufacturer ? "manufacturer" : "category")}
      onAdd={async (names) => {
        const added = await save.addModels(names);
        if (added !== null) onAdded(added, stepBars("done", withManufacturer));
      }}
    />
  );
}
