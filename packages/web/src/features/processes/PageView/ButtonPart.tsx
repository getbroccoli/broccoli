import { useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";
import { Button } from "@broccoli/web-sdk/ui";

import { PageRecordDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { idOf } from "./idOf";

type Props = {
  label: string;
  variant?: "primary" | "secondary";
  requires?: { recordType: string; recordId: unknown; access: "update" };
};

/**
 * A button that gives its `press` event, such as the step's result; with `requires`, shown only
 * once the viewer is known to be allowed to update that record, and a retry when that read fails.
 */
export function ButtonPart({ element, emit }: ComponentRenderProps<Props>) {
  const { label, variant = "primary", requires } = element.props;
  const recordId = idOf(requires?.recordId);
  // The same request as the record's other parts, so Apollo sends it once.
  const access = useQuery(PageRecordDocument, {
    variables: { recordType: requires?.recordType ?? "", ids: recordId ? [recordId] : [] },
    skip: !requires || !recordId,
    // As the record's other parts ask, so a retry from any of them shows here too.
    fetchPolicy: "network-only",
  });
  if (requires && access.error && !access.data) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => void access.refetch()}>
        {t("processes.list.retry")}
      </Button>
    );
  }
  if (requires && !access.data?.recordsByIds[0]?.access.canUpdate) return null;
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
