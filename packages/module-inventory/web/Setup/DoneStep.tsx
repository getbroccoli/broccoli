import { Plus } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useNavigate } from "@getbroccoli/web-sdk/router";
import { type SetupStepView, SetupWizardStep } from "@getbroccoli/web-sdk/setup";

import { t } from "../i18n";

type Props = {
  steps: SetupStepView[];
  title: string;
  text: string;
  /** The way not taken yet, as an `OtherWay`. */
  children?: ReactNode;
};

/** The end of setup: what was added, on to the first asset or Inventory, and the other way in. */
export function DoneStep({ steps, title, text, children }: Props) {
  const navigate = useNavigate();
  return (
    <SetupWizardStep
      steps={steps}
      title={title}
      description={text}
      widthClass="max-w-[720px]"
      submitLabel={
        <>
          <Plus aria-hidden />
          {t("inventorySetup.done.newAsset")}
        </>
      }
      leave={(className) => (
        <button
          type="button"
          className={className}
          onClick={() => void navigate({ href: "/inventory" })}
        >
          {t("inventorySetup.done.open")}
        </button>
      )}
      onSubmit={() => void navigate({ href: "/inventory/new-asset" })}
    >
      {children}
    </SetupWizardStep>
  );
}
