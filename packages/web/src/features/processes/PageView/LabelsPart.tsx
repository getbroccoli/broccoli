import { skipToken, useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";

import { RecordLabelsDocument } from "@/__generated__/graphql";
import { LabelChips } from "@/features/labels";
import { t } from "@/i18n";

import { idOf } from "./idOf";
import { RecordLabelPicker } from "./RecordLabelPicker";

type Props = { recordType: string; recordId: unknown };

/** A record's labels, with a picker for people who can change them. */
export function LabelsPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId } = element.props;
  const id = idOf(recordId);
  const { data, refetch } = useQuery(
    RecordLabelsDocument,
    id ? { variables: { recordType, recordId: id } } : skipToken,
  );
  if (!id || !data) return null;
  const { labels, canChange } = data.recordLabels;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted-foreground">{t("labels.title")}</span>
      <div className="flex flex-wrap items-center gap-2">
        {labels.length ? (
          <LabelChips ids={labels.map(({ id }) => id)} />
        ) : (
          <span className="text-sm text-muted-foreground">{t("labels.none")}</span>
        )}
        {canChange && (
          <RecordLabelPicker
            key={JSON.stringify([recordType, id])}
            record={{ recordType, recordId: id }}
            labels={labels}
            refetch={refetch}
          />
        )}
      </div>
    </div>
  );
}
