import type { ReactNode } from "react";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { type SetupStepView, SetupWizardStep } from "@getbroccoli/web-sdk/setup";

import { t } from "../i18n";

type Props = {
  steps: SetupStepView[];
  title: string;
  text: string;
  canAddAssets: boolean;
  /** The way not taken yet, as an `OtherWay`. */
  children?: ReactNode;
};

/** The end of setup: what was added, on to Inventory, and the ways to add more. */
export function DoneStep({ steps, title, text, canAddAssets, children }: Props) {
  const navigate = useNavigate();
  return (
    <SetupWizardStep
      steps={steps}
      title={title}
      description={text}
      widthClass="max-w-[720px]"
      submitLabel={t("inventorySetup.done.open")}
      leave={
        canAddAssets
          ? (className) => (
              <button
                type="button"
                className={className}
                onClick={() => void navigate({ href: "/inventory/new-asset" })}
              >
                {t("inventorySetup.done.newAsset")}
              </button>
            )
          : undefined
      }
      onSubmit={() => void navigate({ href: "/inventory" })}
    >
      {children}
    </SetupWizardStep>
  );
}
