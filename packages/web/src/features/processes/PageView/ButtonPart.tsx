import { useQuery } from "@apollo/client/react";
import type { ComponentRenderProps } from "@json-render/react";
import { CircleNotch } from "@phosphor-icons/react";
import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";
import { Button } from "@getbroccoli/web-sdk/ui";
import { use, useState, useSyncExternalStore } from "react";

import { PageRecordDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { idOf } from "./idOf";
import { draftActionBlocked, DraftUploads } from "./draftUploads";
import { InDialog } from "./inDialog";
import { PageCall } from "./pageCall";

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
 * retry when that read fails. In a dialog's actions, a primary button is its form's submit button,
 * so Enter in a field presses it.
 */
export function ButtonPart({ element, emit }: ComponentRenderProps<Props>) {
  const { label, variant = "primary", requires } = element.props;
  const inDialog = use(InDialog);
  const submits = inDialog === "actions" && variant === "primary";
  const busy = use(PageCall).busy;
  const uploads = use(DraftUploads);
  const pending = useSyncExternalStore(uploads.subscribe, uploads.getSnapshot);
  const blocked = draftActionBlocked(
    element.on?.press as PageActionBinding | undefined,
    pending.values(),
  );
  const [pressed, setPressed] = useState(false);
  // The call ended: the next press starts a new one, and no spinner marks this button meanwhile.
  if (!busy && pressed) setPressed(false);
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
      type={submits ? "submit" : "button"}
      size={inDialog ? "default" : "lg"}
      variant={variant === "primary" ? "default" : "outline"}
      className={inDialog ? undefined : "w-full sm:w-fit sm:px-4"}
      disabled={blocked}
      aria-busy={busy && pressed}
      onClick={(event) => {
        // The page's `press` binding runs the action, not the browser's form submission.
        if (submits) event.preventDefault();
        setPressed(true);
        emit("press");
      }}
    >
      {busy && pressed && <CircleNotch aria-hidden className="size-4 motion-safe:animate-spin" />}
      {label}
    </Button>
  );
}
