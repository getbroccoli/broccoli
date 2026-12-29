import type { SetupStepView } from "@getbroccoli/web-sdk/setup";

import { t } from "../i18n";

/** The steps with bars, which lead to common models. */
export type PickStep = "category" | "manufacturer" | "models";

/** The bars above a step; all done once the models are added. */
export function stepBars(current: PickStep | "done", withManufacturer: boolean): SetupStepView[] {
  const steps: PickStep[] = withManufacturer
    ? ["category", "manufacturer", "models"]
    : ["category", "models"];
  const at = current === "done" ? steps.length : steps.indexOf(current);
  return steps.map((id, index) => ({
    id,
    title: t(`inventorySetup.step.${id}`),
    state: index < at ? "done" : index === at ? "current" : "later",
  }));
}
