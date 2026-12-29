import { ListChecks, Package, UploadSimple } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";
import { SetupChoiceCard, SetupWizardStep } from "@getbroccoli/web-sdk/setup";
import { cn } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

import { counted } from "./counted";

type Props = {
  /** What the company has when setup is opened again; undefined the first time. */
  has: { assets: number; models: number } | undefined;
  saving: boolean;
  failure: string | null;
  leave: (className: string) => ReactNode;
  canImport: boolean;
  /** Undefined until the import is ready to open. */
  onImport: (() => void) | undefined;
  onPickModels: () => void;
  onStartEmpty: () => void;
};

/** The first choice: a spreadsheet, common models or, the first time, nothing. */
export function StartStep(props: Props) {
  const { has, canImport, onImport, onPickModels, onStartEmpty } = props;
  const [way, setWay] = useState<"import" | "common" | "empty">(has ? "common" : "import");
  const chosen = way === "import" && !canImport ? "common" : way;
  const start = { import: onImport, common: onPickModels, empty: onStartEmpty }[chosen];
  return (
    <SetupWizardStep
      steps={[]}
      title={t(has ? "inventorySetup.again.title" : "inventorySetup.start.title")}
      description={
        has && has.assets + has.models > 0
          ? t(has.assets > 0 ? "inventorySetup.again.text" : "inventorySetup.again.modelsOnly", {
              assets: counted("inventorySetup.assets", has.assets),
              models: counted("inventorySetup.models", has.models),
            })
          : t("inventorySetup.start.text")
      }
      widthClass={has ? "max-w-[720px]" : "max-w-[1000px]"}
      submitLabel={t("inventorySetup.continue")}
      submitDisabled={props.saving || !start}
      failure={props.failure}
      leave={has && props.leave}
      onSubmit={() => start?.()}
    >
      <fieldset className={cn("grid gap-3", has ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
        <legend className="sr-only">{t("inventorySetup.start.legend")}</legend>
        {canImport && (
          <SetupChoiceCard
            name="inventory-setup"
            icon={UploadSimple}
            title={t("inventorySetup.import.title")}
            hint={t("inventorySetup.import.hint")}
            gives={[
              t("inventorySetup.import.files"),
              t("inventorySetup.import.adds"),
              t("inventorySetup.import.check"),
            ]}
            shortOnPhone
            selected={chosen === "import"}
            onSelect={() => setWay("import")}
          />
        )}
        <SetupChoiceCard
          name="inventory-setup"
          icon={ListChecks}
          title={t("inventorySetup.common.title")}
          hint={t("inventorySetup.common.hint")}
          gives={[t("inventorySetup.common.choice"), t("inventorySetup.common.use")]}
          lacks={t("inventorySetup.common.lacks")}
          shortOnPhone
          selected={chosen === "common"}
          onSelect={() => setWay("common")}
        />
        {!has && (
          <SetupChoiceCard
            name="inventory-setup"
            icon={Package}
            title={t("inventorySetup.empty.title")}
            hint={t("inventorySetup.empty.hint")}
            gives={[t("inventorySetup.empty.opens"), t("inventorySetup.empty.later")]}
            shortOnPhone
            selected={chosen === "empty"}
            onSelect={() => setWay("empty")}
          />
        )}
      </fieldset>
    </SetupWizardStep>
  );
}
