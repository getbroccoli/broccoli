import type { ComponentProps } from "react";
import { SetupChecklist, SetupChecklistRow, SetupWizardStep } from "@getbroccoli/web-sdk/setup";

import { t } from "../i18n";

import { counted } from "./counted";
import { type SetupCategory, type SetupChoices, toggled } from "./setupChoices";
import { CATEGORY_EXAMPLES } from "./suchAs";

type Props = Pick<
  ComponentProps<typeof SetupWizardStep>,
  "steps" | "failure" | "leave" | "onBack"
> & {
  categories: readonly SetupCategory[];
  choices: SetupChoices;
  onChange: (choices: SetupChoices) => void;
  onContinue: () => void;
};

/** What the company keeps track of, from its own active categories. */
export function CategoryStep({ categories, choices, onChange, onContinue, ...frame }: Props) {
  return (
    <SetupWizardStep
      {...frame}
      title={t("inventorySetup.category.title")}
      description={t("inventorySetup.category.text")}
      widthClass="max-w-[720px]"
      submitLabel={t("inventorySetup.continue")}
      submitDisabled={choices.categories.length === 0}
      note={counted("inventorySetup.category.chosen", choices.categories.length)}
      onSubmit={onContinue}
    >
      {categories.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("inventorySetup.category.none")}</p>
      ) : (
        <SetupChecklist
          title={t("inventorySetup.category.title")}
          titleHidden
          columns={[t("inventorySetup.step.category"), t("inventorySetup.suchAs")]}
        >
          {categories.map(({ id, name }) => (
            <SetupChecklistRow
              key={id}
              checked={choices.categories.includes(id)}
              onToggle={() => onChange({ ...choices, categories: toggled(choices.categories, id) })}
              name={name}
              detail={CATEGORY_EXAMPLES[id] ?? ""}
            />
          ))}
        </SetupChecklist>
      )}
    </SetupWizardStep>
  );
}
