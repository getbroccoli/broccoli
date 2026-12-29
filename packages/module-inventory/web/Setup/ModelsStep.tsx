import type { ComponentProps } from "react";
import { SetupWizardStep } from "@getbroccoli/web-sdk/setup";

import { t } from "../i18n";

import { counted } from "./counted";
import { ModelGroupSection } from "./ModelGroupSection";
import { type ModelGroup, pickedModels, type SetupChoices, toggled } from "./setupChoices";

type Props = Pick<
  ComponentProps<typeof SetupWizardStep>,
  "steps" | "failure" | "leave" | "onBack"
> & {
  groups: readonly ModelGroup[];
  choices: SetupChoices;
  /** The company's own model names, in lower case. */
  takenNames: ReadonlySet<string>;
  saving: boolean;
  onChange: (choices: SetupChoices) => void;
  onAdd: (names: string[]) => Promise<void>;
};

/** The common models to add, in groups that fold; the first is open. */
export function ModelsStep(props: Props) {
  const { groups, choices, takenNames, saving, onChange, onAdd, ...frame } = props;
  const picked = pickedModels(groups, choices, takenNames);
  return (
    <SetupWizardStep
      {...frame}
      title={t("inventorySetup.pick.title")}
      description={t("inventorySetup.pick.text")}
      widthClass="max-w-[720px]"
      submitLabel={
        picked.length === 0
          ? t("inventorySetup.pick.add.none")
          : counted("inventorySetup.pick.add", picked.length)
      }
      submitDisabled={picked.length === 0 || saving}
      onSubmit={() => void onAdd(picked)}
    >
      <div className="overflow-hidden rounded-xl border border-border shadow-xs">
        {groups.map((group, index) => (
          <ModelGroupSection
            key={group.id}
            group={group}
            startsOpen={index === 0}
            picked={picked}
            takenNames={takenNames}
            onToggle={(name) => onChange({ ...choices, models: toggled(choices.models, name) })}
          />
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{t("inventorySetup.pick.notListed")}</p>
    </SetupWizardStep>
  );
}
