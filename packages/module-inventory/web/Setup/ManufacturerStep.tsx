import type { ComponentProps } from "react";
import { SetupChecklist, SetupChecklistRow, SetupWizardStep } from "@getbroccoli/web-sdk/setup";
import { cn } from "@getbroccoli/web-sdk/ui";

import { t } from "../i18n";

import { counted } from "./counted";
import {
  chosenManufacturers,
  manufacturerKey,
  manufacturersIn,
  type SetupCategory,
  type SetupChoices,
  toggled,
} from "./setupChoices";
import { MANUFACTURER_EXAMPLES } from "./suchAs";

type Props = Pick<
  ComponentProps<typeof SetupWizardStep>,
  "steps" | "failure" | "leave" | "onBack"
> & {
  /** The ticked categories whose models are picked by manufacturer. */
  categories: readonly SetupCategory[];
  choices: SetupChoices;
  canContinue: boolean;
  onChange: (choices: SetupChoices) => void;
  onContinue: () => void;
};

/** Which manufacturers' devices and equipment the company uses, a list per category. */
export function ManufacturerStep(props: Props) {
  const { categories, choices, canContinue, onChange, onContinue, ...frame } = props;
  const severalLists = categories.length > 1;
  return (
    <SetupWizardStep
      {...frame}
      title={t("inventorySetup.manufacturer.title")}
      description={t("inventorySetup.manufacturer.text")}
      widthClass={severalLists ? "max-w-[960px]" : "max-w-[720px]"}
      submitLabel={t("inventorySetup.continue")}
      submitDisabled={!canContinue}
      note={counted("inventorySetup.manufacturer.chosen", chosenManufacturers(categories, choices))}
      onSubmit={onContinue}
    >
      <div className={cn("grid gap-3.5", severalLists && "lg:grid-cols-2 lg:gap-5")}>
        {categories.map(({ id, name }) => (
          <SetupChecklist
            key={id}
            title={name}
            columns={[t("inventorySetup.step.manufacturer"), t("inventorySetup.suchAs")]}
          >
            {manufacturersIn(id).map((manufacturer) => {
              const key = manufacturerKey(id, manufacturer);
              return (
                <SetupChecklistRow
                  key={key}
                  checked={choices.manufacturers.includes(key)}
                  onToggle={() =>
                    onChange({ ...choices, manufacturers: toggled(choices.manufacturers, key) })
                  }
                  name={manufacturer}
                  detail={MANUFACTURER_EXAMPLES[id]?.[manufacturer] ?? ""}
                />
              );
            })}
          </SetupChecklist>
        ))}
      </div>
    </SetupWizardStep>
  );
}
