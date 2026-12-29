import { useViewer } from "@getbroccoli/web-sdk/people";

import type { DocumentVisibility } from "@/__generated__/graphql";
import { RecordLabelPicker } from "@/features/labels";
import { t } from "@/i18n";

import type { DocumentCategorySection, DocumentSubject } from "../cache";
import { useVisibilityText } from "../useVisibilityText";
import { categoryVisibilityText, type VisibilityText } from "../visibility";
import { VisibilityChoice } from "../VisibilityChoice";

type Props = {
  employee: DocumentSubject;
  /** The category the files go to; undefined once it is gone. */
  section: DocumentCategorySection | undefined;
  several: boolean;
  disabled: boolean;
  visibility: DocumentVisibility | null;
  onVisibilityChange: (visibility: DocumentVisibility) => void;
  labelIds: readonly string[];
  onLabelsChange: (labelIds: readonly string[]) => void;
};

/** Who can see the files, to choose where the viewer decides that, and their labels. */
export function DocumentChoices({ employee, section, several, disabled, ...choices }: Props) {
  const { visibility, onVisibilityChange, labelIds, onLabelsChange } = choices;
  const mayCreateLabels = useViewer().operations.includes("MANAGE_LABELS");
  const visibilityText = useVisibilityText(employee);
  return (
    <fieldset disabled={disabled} className="contents">
      {employee && section?.canChooseVisibility ? (
        <div className="flex flex-col gap-2">
          <VisibilityChoice value={visibility} employee={employee} onChange={onVisibilityChange} />
          <p className="text-[13px] text-muted-foreground">
            {startText(section.category, visibility, several, visibilityText)}
          </p>
        </div>
      ) : (
        section?.category.visibility && (
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">{t("documents.visibility.label")}</p>
            <p className="text-sm text-muted-foreground">
              {employee
                ? visibilityText(section.category.visibility)
                : categoryVisibilityText(section.category)}
            </p>
          </div>
        )
      )}
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium">{t("documents.add.labels")}</p>
        <RecordLabelPicker
          record={{ onChoose: onLabelsChange }}
          labelIds={labelIds}
          canChange={mayCreateLabels}
          bordered
        />
      </div>
    </fieldset>
  );
}

/** Says what the category starts its files with, and that these differ once they do. */
function startText(
  category: { name: string; visibility: DocumentVisibility | null },
  shown: DocumentVisibility | null,
  several: boolean,
  visibilityText: VisibilityText,
): string {
  const start = t("documents.visibility.startsWith", {
    category: category.name,
    visibility: visibilityText(category.visibility),
  });
  if (shown === category.visibility) return start;
  const changed = several ? "documents.visibility.changedSeveral" : "documents.visibility.changed";
  return `${start} ${t(changed)}`;
}
