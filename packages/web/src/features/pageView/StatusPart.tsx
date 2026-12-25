import type { ComponentRenderProps } from "@json-render/react";
import { StatusPill } from "@getbroccoli/web-sdk/ui";

import { idOf } from "./idOf";
import { OptionIcon } from "./OptionIcon";
import { usePageRecord } from "./usePageRecord";

type Props = { recordType: string; recordId: unknown; field: string };

/**
 * A record's choice field as a status badge, named by the field for screen readers: the option's
 * tone when it has one, else the badge every option had.
 */
export function StatusPart({ element }: ComponentRenderProps<Props>) {
  const { recordType, recordId, field: name } = element.props;
  const record = usePageRecord(recordType, idOf(recordId), [name]);
  if (record.status !== "ready") return null;
  const [field] = record.fields;
  const value = record.values[name];
  const option = field?.options.find(({ id }) => id === value);
  if (!field || !option) return null;
  const named = <span className="sr-only">{`${field.label}: `}</span>;
  const icon = <OptionIcon name={option.icon} />;
  if (option.tone) {
    return (
      <StatusPill tone={option.tone}>
        {named}
        {icon}
        {option.label}
      </StatusPill>
    );
  }
  return (
    <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
      <span aria-hidden className="size-2 rounded-full bg-brand" />
      {named}
      {icon}
      {option.label}
    </p>
  );
}
