import { useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";
import { Button } from "@getbroccoli/web-sdk/ui";

import { PageRecordDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { idOf } from "./idOf";

type Props = {
  label: string;
  variant?: "primary" | "secondary";
  requires?:
    | { recordType: string; recordId: unknown; access: "update" }
    | { recordType: string; access: "create" };
};

/**
 * A button that gives its `press` event, such as the step's result; with `requires`, shown only
 * once the viewer is known to be allowed to update that record or add one of that type, and a
 * retry when that read fails.
 */
export function ButtonPart({ element, emit }: ComponentRenderProps<Props>) {
  const { label, variant = "primary", requires } = element.props;
  const creates = requires?.access === "create";
  const recordId = requires && !creates ? idOf(requires.recordId) : undefined;
  // The same request as the record's other parts, so Apollo sends it once.
  const access = useQuery(PageRecordDocument, {
    variables: { recordType: requires?.recordType ?? "", ids: recordId ? [recordId] : [] },
    skip: !requires || creates || !recordId,
    // As the record's other parts ask, so a retry from any of them shows here too.
    fetchPolicy: "network-only",
  });
  // The same request as the page's record lists.
  const types = useQuery(RecordListTypeDocument, { skip: !creates, fetchPolicy: "cache-first" });
  const check = creates ? types : access;
  if (requires && check.error && !check.data) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => void check.refetch()}>
        {t("processes.list.retry")}
      </Button>
    );
  }
  const allowed = creates
    ? types.data?.recordTypes.find(({ recordType }) => recordType === requires.recordType)
        ?.canCreate
    : access.data?.recordsByIds[0]?.access.canUpdate;
  if (requires && !allowed) return null;
  return (
    <Button
      type="button"
      size="lg"
      variant={variant === "primary" ? "default" : "outline"}
      className="w-full sm:w-fit sm:px-4"
      onClick={() => emit("press")}
    >
      {label}
    </Button>
  );
}
