import { useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";
import { Button } from "@broccoli/web-sdk/ui";

import { PageRecordAccessDocument } from "@/__generated__/graphql";

import { idOf } from "./idOf";

type Props = {
  label: string;
  variant?: "primary" | "secondary";
  requires?: { recordType: string; recordId: unknown; access: "update" };
};

/**
 * A button that gives its `press` event, such as the step's result; with `requires`, shown only
 * once the viewer is known to be allowed to update that record.
 */
export function ButtonPart({ element, emit }: ComponentRenderProps<Props>) {
  const { label, variant = "primary", requires } = element.props;
  const recordId = idOf(requires?.recordId);
  const access = useQuery(PageRecordAccessDocument, {
    variables: { recordType: requires?.recordType ?? "", ids: recordId ? [recordId] : [] },
    skip: !requires || !recordId,
    // A record's access changes with grants, so each page asks again.
    fetchPolicy: "no-cache",
  });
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
