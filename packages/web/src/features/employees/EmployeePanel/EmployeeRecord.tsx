import { useBlocker, useNavigate, useRouteContext, useSearch } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn, Tabs, TabsList, TabsPanel, TabsTab } from "@getbroccoli/web-sdk/ui";

import type { EmployeePanel_EmployeeFragment } from "@/__generated__/graphql";
import { EmployeeDocuments } from "@/features/documents";
import {
  type CopiedLink,
  CopiedLinkDialog,
  InviteDialog,
  useModuleProfiles,
} from "@/features/invites";
import { EditBar, FieldValue } from "@/features/records";
import { t } from "@/i18n";

import { DiscardChangesDialog } from "./DiscardChangesDialog";
import { EmployeeDetails } from "./EmployeeDetails";
import { EmployeeHeader } from "./EmployeeHeader";
import { EmployeeHistory } from "./EmployeeHistory";
import { TermsTabFooter } from "./TermsTabFooter";
import { EmploymentTermsTab, useTermsTabEdits } from "./EmploymentTermsTab";
import { EMPLOYEE_DESCRIPTION, employeeDescriptionWith } from "./employeeDescription";
import { shownTab } from "./employeePanelSearch";
import { INPUT_KEYS } from "./employeeDraft";
import { KeyFacts } from "./KeyFacts";
import { RemoveEmployeeDialog } from "./RemoveEmployeeDialog";
import { useEmployeeDraft } from "./useEmployeeDraft";
import { personOverviewParts } from "./moduleParts";
import { termsTabAccess } from "./termsTabAccess";

type Props = {
  employee: EmployeePanel_EmployeeFragment;
  onClose: () => void;
};

/**
 * One loaded person in their panel: header, then tabs for an overview of key facts, time off and
 * fields edited in place with one Save, and their history. Leaving with unsaved changes asks first.
 */
export function EmployeeRecord({ employee, onClose }: Props) {
  const draft = useEmployeeDraft(employee);
  const overviewParts = personOverviewParts.useParts();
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
  const { tab } = useSearch({ from: "/_authenticated/people/$employeeId" });
  const shown = shownTab(tab, { canReadTerms: employee.employmentTerms !== null });
  const navigate = useNavigate({ from: "/people/$employeeId" });
  const { me } = useRouteContext({ from: "/_authenticated" });
  const { operations } = me;
  const termsTab = termsTabAccess(operations);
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

      <Tabs
        value={shown}
        onValueChange={(value: typeof tab) => {
          // An edit with nothing picked closes with its tab; a changed one asks first.
          if (tabEdits === 0) edits.close();
          void navigate({ search: (previous) => ({ ...previous, tab: value }) });
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <TabsList aria-label={t("people.panel.tabs", { name: fullName })} className="px-6 pt-1">
          <TabsTab value="overview" className="pt-2">
            {t("people.panel.tab.overview")}
          </TabsTab>
          {employee.employmentTerms && (
            <TabsTab value="terms" className="pt-2">
              {t("people.panel.tab.terms")}
            </TabsTab>
          )}
          <TabsTab value="history" className="pt-2">
            {t("people.panel.tab.history")}
          </TabsTab>
        </TabsList>
        <VisitedPanel value="overview" shown={shown} className="flex flex-col gap-6">
          <KeyFacts
            startDate={employee.startDate ?? null}
            email={
              <FieldValue
                field={EMAIL_FIELD}
                recordId={employee.id}
                saved={draft.saved.email ?? null}
                draft={draft.draft.email}
                error={draft.fieldErrors.email}
                disabled={draft.saving}
                readOnly={!canEdit("email")}
                onEdit={(value) => draft.edit("email", value)}
                onRevert={() => draft.revert("email")}
              />
            }
            emailMark={
              draft.fieldErrors.email
                ? "invalid"
                : draft.changed.includes("email")
                  ? "changed"
                  : null
            }
            signIn={
              employee.signInStatus
                ? {
                    status: employee.signInStatus,
                    // Inviting stays the signed-in user's own business, never done as someone else.
                    onInvite: me.actingAs ? null : () => setInviting(true),
                  }
                : null
            }
          />

          {overviewParts.map((Overview, index) => (
            <Overview key={index} employee={employee} />
          ))}

          <EmployeeDocuments employeeId={employee.id} />

          <EmployeeDetails employee={employee} draft={draft} canEdit={canEdit} canTest={canTest} />
        </VisitedPanel>
        {employee.employmentTerms && (
          <VisitedPanel value="terms" shown={shown}>
            <EmploymentTermsTab
              employeeId={employee.id}
              firstName={employee.firstName}
              viewerIsPerson={me.employee?.id === employee.id}
              linksToSettings={termsTab.linksToSettings}
              change={termsTab.change ? termsChange : null}
              weekEdit={termsTab.weekEdit ? weekEdit : null}
              partEdits={termsTab.partEdits ? partEdits : null}
            />
          </VisitedPanel>
        )}
        <VisitedPanel value="history" shown={shown}>
          <EmployeeHistory employeeId={employee.id} customFields={customFields} />
        </VisitedPanel>
      </Tabs>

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

const EMAIL_FIELD = EMPLOYEE_DESCRIPTION.fields.find((field) => field.key === "email")!;

/** A tab's panel that mounts on its first visit and then stays, so switching back neither reloads nor redraws it. */
function VisitedPanel({
  value,
  shown,
  className,
  children,
}: {
  value: string;
  shown: string;
  className?: string;
  children: ReactNode;
}) {
  const [visited, setVisited] = useState(value === shown);
  if (!visited && value === shown) setVisited(true);
  return (
    <TabsPanel
      value={value}
      keepMounted
      className={cn("subtle-scrollbar flex-1 overflow-y-auto px-6 py-6", className)}
    >
      {visited && children}
    </TabsPanel>
  );
}
