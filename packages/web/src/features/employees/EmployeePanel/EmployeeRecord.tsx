import { useBlocker, useRouteContext } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import type {
  EmployeePanel_EmployeeFragment,
  EmployeePanelTabs_DocumentsFragment,
} from "@/__generated__/graphql";
import {
  type CopiedLink,
  CopiedLinkDialog,
  InviteDialog,
  useModuleProfiles,
} from "@/features/invites";
import { EditBar } from "@/features/records";
import { t } from "@/i18n";

import { DiscardChangesDialog } from "./DiscardChangesDialog";
import { EmployeeHeader } from "./EmployeeHeader";
import { EmployeeTabs } from "./EmployeeTabs";
import { TermsTabFooter } from "./TermsTabFooter";
import { useTermsTabEdits } from "./EmploymentTermsTab";
import { employeeDescriptionWith } from "./employeeDescription";
import { INPUT_KEYS } from "./employeeDraft";
import { RemoveEmployeeDialog } from "./RemoveEmployeeDialog";
import { useEmployeeDraft } from "./useEmployeeDraft";

type Props = {
  employee: EmployeePanel_EmployeeFragment & EmployeePanelTabs_DocumentsFragment;
  onClose: () => void;
};

/**
 * One loaded person in their panel: header, their tabs, and the footer their open edit or unsaved
 * changes need. Leaving with unsaved changes asks first.
 */
export function EmployeeRecord({ employee, onClose }: Props) {
  const draft = useEmployeeDraft(employee);
  const person = { employeeId: employee.id, firstName: employee.firstName };
  const edits = useTermsTabEdits(person);
  const { termsChange, weekEdit, partEdits } = edits;
  const tabEdits = edits.changedCount;
  const unsaved = draft.changed.length > 0 || tabEdits > 0;
  const [removing, setRemoving] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [copiedLink, setCopiedLink] = useState<CopiedLink | null>(null);
  // Set once the employee is removed, so closing their panel asks nothing.
  const removed = useRef(false);
  const blocker = useBlocker({
    shouldBlockFn: () => !removed.current && unsaved,
    enableBeforeUnload: () => !removed.current && unsaved,
    withResolver: true,
  });
  // A save can finish while navigation is already waiting for the discard decision.
  useEffect(() => {
    if (blocker.status === "blocked" && !unsaved) blocker.proceed();
  }, [blocker, unsaved]);
  const fullName = `${employee.firstName} ${employee.lastName}`;
  const { me } = useRouteContext({ from: "/_authenticated" });
  const { operations } = me;
  const editable = new Set(employee.access.editableFields);
  // Testing the owner or someone who hasn't joined is allowed; acting as someone is not.
  const canTest = operations.includes("MANAGE_PERMISSIONS") && !me.actingAs;
  const canEdit = (key: string) =>
    key === "permissionProfiles"
      ? operations.includes("MANAGE_PERMISSIONS") &&
        !employee.permissionProfiles?.includes("OWNER") &&
        !me.actingAs
      : editable.has(INPUT_KEYS[key as keyof typeof INPUT_KEYS] ?? key);
  const customFields = employee.fields.map(({ field }) => field);
  const moduleProfiles = useModuleProfiles();
  // In panel order, as the person reads the fields.
  const changedLabels = employeeDescriptionWith(customFields, moduleProfiles)
    .fields.filter((field) => draft.changed.includes(field.key))
    .map((field) => field.label);

  return (
    <>
      <EmployeeHeader
        employee={employee}
        onInvite={() => setInviting(true)}
        onLinkCreated={setCopiedLink}
        onRemove={() => setRemoving(true)}
      />

      <EmployeeTabs
        employee={employee}
        draft={draft}
        canEdit={canEdit}
        canTest={canTest}
        onInvite={me.actingAs ? null : () => setInviting(true)}
        edits={edits}
        viewerEmployeeId={me.employee?.id ?? null}
        operations={operations}
        showsDocuments={employee.readableDocumentCategories != null}
      />

      <TermsTabFooter
        termsChange={termsChange}
        weekEdit={weekEdit}
        partEdits={partEdits}
        firstName={employee.firstName}
      />
      {!edits.open && draft.changed.length > 0 && (
        <div className="border-t border-border px-4 py-3">
          <EditBar
            changedLabels={changedLabels}
            reason={draft.reason}
            onReasonChange={draft.setReason}
            saving={draft.saving}
            failureMessage={
              draft.failure &&
              t(draft.failure === "removed" ? "people.panel.saveRemoved" : "records.edit.failed")
            }
            onCancel={draft.cancel}
            onSave={() => void draft.save()}
          />
        </div>
      )}

      <DiscardChangesDialog
        open={blocker.status === "blocked"}
        count={draft.changed.length + tabEdits}
        name={fullName}
        // Navigation goes on once nothing is changed; a tab switch keeps the record open.
        onDiscard={() => {
          draft.cancel();
          edits.close();
        }}
        onKeepEditing={() => blocker.reset?.()}
      />
      <InviteDialog people={[employee]} open={inviting} onOpenChange={setInviting} />
      <CopiedLinkDialog link={copiedLink} onClose={() => setCopiedLink(null)} />
      <RemoveEmployeeDialog
        open={removing}
        onOpenChange={setRemoving}
        employee={employee}
        onRemoved={() => {
          removed.current = true;
          onClose();
        }}
      />
    </>
  );
}
