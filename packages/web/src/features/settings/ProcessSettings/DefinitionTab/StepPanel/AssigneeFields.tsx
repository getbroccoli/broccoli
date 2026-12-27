import { t } from "@/i18n";

import { type AssigneeRule, assigneeWords, type DraftView } from "../../definition";
import { SelectField } from "../../fields";

type Props = {
  assignee: AssigneeRule;
  view: DraftView;
  onChange: (assignee: AssigneeRule) => void;
};

/** Who gets the task, and who does when that finds nobody. */
export function AssigneeFields({ assignee, view, onChange }: Props) {
  const { otherwise, ...rule } = assignee;
  const rules = new Map(assigneeRules(view).map((one) => [ruleId(one), one]));
  const choices = [...rules].map(([value, one]) => ({ value, label: assigneeWords(one, view) }));
  const chosen = ruleId(rule);
  return (
    <>
      <SelectField
        label={t("processBuilder.step.who")}
        value={chosen}
        choices={choices}
        onChange={(id) =>
          onChange({
            ...rules.get(id)!,
            ...(otherwise && ruleId(otherwise) !== id && { otherwise }),
          })
        }
      />
      <SelectField
        label={t("processBuilder.step.fallback")}
        value={otherwise ? ruleId(otherwise) : NOBODY}
        choices={[
          { value: NOBODY, label: t("processBuilder.step.fallback.none") },
          ...choices.filter(({ value }) => value !== chosen),
        ]}
        onChange={(id) => onChange(id === NOBODY ? rule : { ...rule, otherwise: rules.get(id)! })}
      />
    </>
  );
}

const NOBODY = "nobody";

/** The rules this process can use: a person's only when it is about one. */
function assigneeRules({ definition, hasPerson, recordType }: DraftView): AssigneeRule[] {
  return [
    ...(hasPerson ? [{ kind: "subject" as const }, { kind: "subjects_manager" as const }] : []),
    { kind: "workspace_owner" },
    ...definition.roles.map(({ key }) => ({ kind: "process_role" as const, role: key })),
    ...(recordType?.employeeFields ?? []).map(({ name }) => ({
      kind: "record_employee" as const,
      field: name,
    })),
  ];
}

function ruleId({ kind, role, field }: AssigneeRule): string {
  return [kind, role ?? field ?? ""].join(":");
}
