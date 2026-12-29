import { Plus } from "@phosphor-icons/react";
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

/** The end of setup: what was added, on to the first asset or Inventory, and the other way in. */
export function DoneStep({ steps, title, text, canAddAssets, children }: Props) {
  const navigate = useNavigate();
  const openInventory = () => void navigate({ href: "/inventory" });
  return (
    <SetupWizardStep
      steps={steps}
      title={title}
      description={text}
      widthClass="max-w-[720px]"
      submitLabel={
        canAddAssets ? (
          <>
            <Plus aria-hidden />
            {t("inventorySetup.done.newAsset")}
          </>
        ) : (
          t("inventorySetup.done.open")
        )
      }
      leave={
        canAddAssets
          ? (className) => (
              <button type="button" className={className} onClick={openInventory}>
                {t("inventorySetup.done.open")}
              </button>
            )
          : undefined
      }
      onSubmit={
        canAddAssets ? () => void navigate({ href: "/inventory/new-asset" }) : openInventory
      }
    >
      {children}
    </SetupWizardStep>
  );
}
