import { Buildings, X } from "@phosphor-icons/react";
import { useBlocker } from "@tanstack/react-router";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, cn, Input, Label, Sheet, SheetContent, SheetTitle } from "@getbroccoli/web-sdk/ui";

import {
  CreateDepartmentDocument,
  DepartmentSettingsDocument,
  type DepartmentSettingsQuery,
  UpdateDepartmentDocument,
} from "@/__generated__/graphql";
import { type DepartmentColour, DiscardChangesDialog } from "@/features/employees";
import { t } from "@/i18n";

import { DeleteDepartment } from "./DeleteDepartment";
import { type DepartmentDraft, departmentUpdateInput, saveLine } from "./departmentDraft";
import { saveFailure } from "./saveFailure";

/** Full screen on a phone, as the terms stack is. */
export const DEPARTMENT_SHEET = "max-md:inset-0 max-md:w-full max-md:rounded-none max-md:border-0";

type Props = {
  /** Null: a new department. */
  department: DepartmentSettingsQuery["departments"][number] | null;
  /** The department's palette entry, which colours its header square. */
  colour: DepartmentColour | undefined;
  onClose: () => void;
};

/** A department's name in its stack; a new department when there is none. */
export function DepartmentEditor({ department, colour, onClose }: Props) {
  const saved = department && { id: department.id, name: department.name };
  // Only the name edited; it follows the saved department until typed, so a reload never turns into a change.
  const [edits, setEdits] = useState<Partial<DepartmentDraft>>({});
  const draft: DepartmentDraft = { name: edits.name ?? department?.name ?? "" };
  // The table is in the server's order, so it reloads with a new department in its place.
  const [createDepartment, creation] = usePayloadMutation(CreateDepartmentDocument, {
    refetch: [DepartmentSettingsDocument],
  });
  const [updateDepartment, update] = usePayloadMutation(UpdateDepartmentDocument);
  const saving = department ? update : creation;
  const busy = saving.loading;
  const failure = saveFailure(saving.payloadError, saving.error);
  const line = saveLine({ saved, draft });
  const edited = draft.name.trim() !== (saved?.name ?? "");

  // Set once saved or deleted, so leaving afterwards asks nothing.
  const done = useRef(false);
  // A slow save may resolve after Back and another department is open, so it must not close that one.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const hasUnsavedChanges = () => !done.current && edited;
  const blocker = useBlocker({
    enableBeforeUnload: hasUnsavedChanges,
    shouldBlockFn: hasUnsavedChanges,
    withResolver: true,
  });
  const finish = () => {
    done.current = true;
    onClose();
  };
  // A save in flight keeps the stack open, so its refusal still shows.
  const close = () => !busy && onClose();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = draft.name.trim();
    try {
      if (!saved) {
        await createDepartment({ variables: { input: { name: draft.name } } });
        toast(t("settings.departments.added", { name: trimmedName }));
      } else {
        const input = departmentUpdateInput(saved, draft);
        if (!input) return;
        await updateDepartment({ variables: { input } });
        toast(t("settings.departments.saved", { name: trimmedName }));
      }
      if (mounted.current) finish();
    } catch {
      // The refusal shows under the form.
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent aria-describedby={undefined} className={DEPARTMENT_SHEET}>
        <form onSubmit={(event) => void save(event)} className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-center gap-4 border-b border-border px-6 py-5">
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
            >
              {colour ? (
                <span className={cn("size-3.5 rounded-[3px]", colour.dot)} />
              ) : (
                <Buildings size={20} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate">
                {department?.name ?? t("settings.departments.new")}
              </SheetTitle>
              {department && (
                <p className="truncate text-[13px] text-muted-foreground">
                  {peopleText(department.peopleCount)}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("settings.departments.close")}
              onClick={close}
            >
              <X />
            </Button>
          </header>

          <div className="subtle-scrollbar flex flex-1 flex-col gap-7 overflow-y-auto px-6 py-6">
            <div className="flex flex-col gap-2">
              <Label htmlFor="department-name">{t("settings.departments.name")}</Label>
              <Input
                id="department-name"
                aria-describedby={department ? "department-rename-help" : undefined}
                value={draft.name}
                autoFocus={!department}
                readOnly={busy}
                onChange={(event) => setEdits({ ...edits, name: event.target.value })}
              />
              {department && (
                <p id="department-rename-help" className="text-[13px] text-muted-foreground">
                  {t("settings.departments.renameHelp")}
                </p>
              )}
            </div>

            {failure && (
              <p role="alert" className="text-sm text-destructive">
                {t(failure, { name: draft.name.trim() })}
              </p>
            )}

            {department && (
              <DeleteDepartment
                department={department}
                disabled={saving.loading}
                onDeleted={finish}
              />
            )}
          </div>

          <footer className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3 max-md:sticky max-md:bottom-0 max-md:bg-background">
            <span role="status" className="min-w-0 flex-[1_1_16rem] text-sm text-muted-foreground">
              {line}
            </span>
            <div className="ml-auto flex gap-3">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                {t("settings.departments.cancel")}
              </Button>
              <Button type="submit" disabled={busy || line === null}>
                {t("settings.departments.save")}
              </Button>
            </div>
          </footer>
        </form>
        <DiscardChangesDialog
          open={blocker.status === "blocked"}
          count={edited ? 1 : 0}
          name={department?.name ?? t("settings.departments.new")}
          onDiscard={() => blocker.proceed?.()}
          onKeepEditing={() => blocker.reset?.()}
        />
      </SheetContent>
    </Sheet>
  );
}

function peopleText(count: number): string {
  return count === 1
    ? t("settings.departments.peopleOne")
    : t("settings.departments.people", { count: String(count) });
}
