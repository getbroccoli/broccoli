import { skipToken, useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";
import { cn } from "@getbroccoli/web-sdk/ui";
import { use } from "react";

import { RecordLabelsDocument } from "@/__generated__/graphql";
import { LabelChips } from "@/features/labels";
import { t } from "@/i18n";

import { idOf } from "./idOf";
import { PageSide, SIDE_ROW_CLASSES } from "./pageSide";
import { RecordLabelPicker } from "./RecordLabelPicker";

type Props = { recordType: string; recordId: unknown };

/** A record's labels in its own row, as the form's other fields show theirs. */
export function LabelsPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId } = element.props;
  const id = idOf(recordId);
  const inSide = use(PageSide);
  const { data, refetch } = useQuery(
    RecordLabelsDocument,
    id ? { variables: { recordType, recordId: id } } : skipToken,
  );
  if (!id || !data) return null;
  const { labels, canChange } = data.recordLabels;
  const labelIds = labels.map((label) => label.id);
  const value = canChange ? (
    <RecordLabelPicker
      key={JSON.stringify([recordType, id])}
      record={{ recordType, recordId: id }}
      labelIds={labelIds}
      canChange
      refetch={refetch}
    />
  ) : labelIds.length ? (
    <LabelChips ids={labelIds} />
  ) : (
    <span className="text-sm text-muted-foreground">{t("labels.none")}</span>
  );
  if (inSide) {
    return (
      <div className={cn("grid text-sm", SIDE_ROW_CLASSES)}>
        <div className="min-w-0">
          <dl className="grid">
            <dt>{t("labels.title")}</dt>
            <dd className="min-w-0">{value}</dd>
          </dl>
        </div>
      </div>
    );
  }
  return (
    <dl className="flex flex-col gap-0.5 text-sm">
      <dt className="text-muted-foreground">{t("labels.title")}</dt>
      <dd className="min-w-0">{value}</dd>
    </dl>
  );
}
