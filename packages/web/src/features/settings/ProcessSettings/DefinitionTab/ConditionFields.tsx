import { Button } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { blankClause, type Clause, type DraftView } from "../definition";
import { ClauseFields } from "./ClauseFields";

type Props = {
  legend: string;
  hint: string;
  clauses: readonly Clause[];
  view: DraftView;
  onChange: (clauses: Clause[] | undefined) => void;
};

/** The conditions that must all hold; undefined once there are none. */
export function ConditionFields({ legend, hint, clauses, view, onChange }: Props) {
  const [first] = view.fields;
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <p className="text-[13px] text-muted-foreground">
        {first ? hint : t("processBuilder.condition.noFields")}
      </p>
      {clauses.map((clause, index) => (
        <ClauseFields
          key={index}
          clause={clause}
          view={view}
          onChange={(changed) => onChange(clauses.with(index, changed))}
          onRemove={() => {
            const rest = clauses.toSpliced(index, 1);
            onChange(rest.length > 0 ? rest : undefined);
          }}
        />
      ))}
      {first && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => onChange([...clauses, blankClause(first)])}
        >
          {t("processBuilder.condition.add")}
        </Button>
      )}
    </fieldset>
  );
}
