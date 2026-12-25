import { Buildings } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { cn, DrawerForm, Input, Label } from "@getbroccoli/web-sdk/ui";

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
import { useUnsavedChanges } from "../useUnsavedChanges";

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
  const changes = draft.name.trim() === (saved?.name ?? "") ? 0 : 1;
  const { blocker, finish } = useUnsavedChanges(changes, onClose);

  const save = async () => {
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
      finish();
    } catch {
      // The refusal shows under the form.
    }
  };

  return (
    <DrawerForm
      icon={
        colour ? (
          <span className={cn("size-3.5 rounded-[3px]", colour.dot)} />
        ) : (
          <Buildings size={20} />
        )
      }
      title={department?.name ?? t("settings.departments.new")}
      subtitle={department && peopleText(department.peopleCount)}
      busy={busy}
      canSave={line !== null}
      note={line}
      onSave={() => void save()}
      onClose={onClose}
    >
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
        <DeleteDepartment department={department} disabled={saving.loading} onDeleted={finish} />
      )}
      <DiscardChangesDialog
        open={blocker.status === "blocked"}
        count={changes}
        name={department?.name ?? t("settings.departments.new")}
        onDiscard={() => blocker.proceed?.()}
        onKeepEditing={() => blocker.reset?.()}
      />
    </DrawerForm>
  );
}

function peopleText(count: number): string {
  return count === 1
    ? t("settings.departments.peopleOne")
    : t("settings.departments.people", { count: String(count) });
}
