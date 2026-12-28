import { useQuery } from "@apollo/client/react";
import { type ComponentRenderProps, useStateStore } from "@json-render/react";
import { CircleNotch } from "@phosphor-icons/react";
import type { PageActionBinding } from "@getbroccoli/web-sdk/pages";
import { Button, DropdownMenuItem } from "@getbroccoli/web-sdk/ui";
import { use, useState, useSyncExternalStore } from "react";

import { PageRecordAccessDocument, RecordListTypeDocument } from "@/__generated__/graphql";
import { t } from "@/i18n";

import { BulkActionsDisabled, BulkDialogs, ClearBulkSelection } from "./bulkAction";
import { idOf } from "./idOf";
import { draftActionBlocked, DraftUploads } from "./draftUploads";
import { InDialog } from "./inDialog";
import { InMenu } from "./inMenu";
import { OptionIcon } from "./OptionIcon";
import { DialogForm, PageCall } from "./pageCall";
import { type ShownWhen, useShownWhen } from "./useShownWhen";

type Props = {
  label: string;
  icon?: string;
  variant?: "primary" | "secondary" | "destructive";
  requires?:
    | { recordType: string; recordId: unknown; access: "update" | "delete" }
    | { recordType: string; access: "create" };
  shownWhen?: ShownWhen;
};

/**
 * A button that gives its `press` event, such as the step's result; with `requires`, shown only
 * once the viewer is known to be allowed to update that record or add one of that type, and a
 * retry when that read fails; with `shownWhen`, only while the record holds one of its values. In
 * a dialog's actions, a primary button is its form's submit button, so Enter in a field presses it.
 */
export function ButtonPart(props: ComponentRenderProps<Props>) {
  const { shownWhen } = props.element.props;
  return shownWhen ? <StateButton shownWhen={shownWhen} {...props} /> : <ShownButton {...props} />;
}

/** The button while its record holds a value it shows for. */
function StateButton({
  shownWhen,
  ...props
}: ComponentRenderProps<Props> & { shownWhen: ShownWhen }) {
  return useShownWhen(shownWhen) ? <ShownButton {...props} /> : null;
}

function ShownButton({ element, emit }: ComponentRenderProps<Props>) {
  const { label, icon, variant = "primary", requires } = element.props;
  const inDialog = use(InDialog);
  const inMenu = use(InMenu);
  const bulkDisabled = use(BulkActionsDisabled);
  const clearPicked = use(ClearBulkSelection);
  const bulkDialogs = use(BulkDialogs);
  const { get } = useStateStore();
  const submits = inDialog === "actions" && variant === "primary";
  const { busy, emitWithSuccess, forms } = use(PageCall);
  const dialogForm = use(DialogForm);
  const uploads = use(DraftUploads);
  const pending = useSyncExternalStore(uploads.subscribe, uploads.getSnapshot);
  const action = element.on?.press as PageActionBinding | undefined;
  const blocked = draftActionBlocked(action, pending.values());
  const [pressed, setPressed] = useState(false);
  // The call ended: the next press starts a new one, and no spinner marks this button meanwhile.
  if (!busy && pressed) setPressed(false);
  const creates = requires?.access === "create";
  const recordId = requires && !creates ? idOf(requires.recordId) : undefined;
  const access = useQuery(PageRecordAccessDocument, {
    variables: { recordType: requires?.recordType ?? "", ids: recordId ? [recordId] : [] },
    skip: !requires || creates || !recordId,
  });
  // The same request as the page's record lists.
  const types = useQuery(RecordListTypeDocument, { skip: !creates, fetchPolicy: "cache-first" });
  if (bulkDisabled) return null;
  const check = creates ? types : access;
  if (requires && check.error && !check.data) {
    if (inMenu) {
      return (
        <DropdownMenuItem ref={inMenu} closeOnClick={false} onClick={() => void check.refetch()}>
          {t("processes.page.retryMenuAction", { label })}
        </DropdownMenuItem>
      );
    }
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => void check.refetch()}>
        {t("processes.list.retry")}
      </Button>
    );
  }
  const allowed = creates
    ? types.data?.recordTypes.find(({ recordType }) => recordType === requires.recordType)
        ?.canCreate
    : access.data?.recordsByIds[0]?.access[
        requires?.access === "delete" ? "canDelete" : "canUpdate"
      ];
  if (requires && !allowed) return null;
  const press = () => {
    setPressed(true);
    if (clearPicked && saves(action)) {
      emitWithSuccess(() => emit("press"), clearPicked);
    } else {
      const statePath = action?.action === "setState" ? action.params.statePath : undefined;
      const wasOpen = statePath !== undefined && get(statePath) === true;
      emit("press");
      // The state action resolves its value and writes synchronously, including state references.
      if (statePath !== undefined && !wasOpen && get(statePath) === true) {
        if (clearPicked) bulkDialogs?.set(statePath, clearPicked);
        else bulkDialogs?.delete(statePath);
      }
    }
  };
  // A press that saves shows its refusal on the form whose state it reads.
  const pressInForm = () => {
    if (!saves(action)) return press();
    const paths = statePathsOf(action);
    forms.submit(forms.formOf(dialogForm === undefined ? paths : [dialogForm, ...paths]), press);
  };
  if (inMenu) {
    return (
      <DropdownMenuItem
        ref={inMenu}
        variant={variant === "destructive" ? "destructive" : "default"}
        disabled={blocked || busy}
        onClick={pressInForm}
      >
        {icon && <OptionIcon name={icon} />}
        {label}
      </DropdownMenuItem>
    );
  }
  return (
    <Button
      type={submits ? "submit" : "button"}
      size={inDialog ? "default" : clearPicked ? "sm" : "lg"}
      variant={BUTTON_VARIANTS[variant]}
      // Own width on every screen. A page column stretches its children, and full width wraps the header.
      className={inDialog || clearPicked ? undefined : "w-fit sm:px-4"}
      disabled={blocked}
      aria-busy={busy && pressed}
      onClick={(event) => {
        // The page's `press` binding runs the action, not the browser's form submission.
        if (submits) event.preventDefault();
        pressInForm();
      }}
    >
      {busy && pressed && <CircleNotch aria-hidden className="size-4 motion-safe:animate-spin" />}
      {icon && <OptionIcon name={icon} />}
      {label}
    </Button>
  );
}

const BUTTON_VARIANTS = {
  primary: "default",
  secondary: "outline",
  destructive: "destructive",
} as const;

/** Whether the press calls a page action or creates a record, whose refusal belongs to the form it reads. */
function saves(action: unknown): boolean {
  return bindingsOf(action).some((binding) => {
    const name = (binding as { action?: unknown } | null)?.action;
    return name === "call" || name === "createRecord";
  });
}

/** The state paths a press reads, which name the form whose refusal it shows. */
function statePathsOf(action: unknown): string[] {
  const paths: string[] = [];
  for (const binding of bindingsOf(action)) readStatePaths(binding, paths);
  return paths;
}

function bindingsOf(action: unknown): unknown[] {
  return Array.isArray(action) ? action : [action];
}

function readStatePaths(value: unknown, paths: string[]): void {
  if (typeof value !== "object" || value === null) return;
  for (const key of ["$state", "$bindState"] as const) {
    const path = (value as Record<string, unknown>)[key];
    if (typeof path === "string") paths.push(path.startsWith("/") ? path : `/${path}`);
  }
  for (const part of Object.values(value)) readStatePaths(part, paths);
}
