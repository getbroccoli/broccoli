import { useNavigate, useSearch } from "@tanstack/react-router";
import { cn, Skeleton, Tabs, TabsList, TabsTab } from "@getbroccoli/web-sdk/ui";

import type { EmployeePanel_EmployeeFragment } from "@/__generated__/graphql";
import { EmployeeDocuments } from "@/features/documents";
import { FieldValue } from "@/features/records";
import { t } from "@/i18n";
import { ModulePart, ModulePartFailed } from "@/lib/modules";

import { EMPLOYEE_DESCRIPTION } from "./employeeDescription";
import { shownTab } from "./employeePanelSearch";
import { EmployeeDetails } from "./EmployeeDetails";
import { EmployeeHistory } from "./EmployeeHistory";
import { EmploymentTermsTab } from "./EmploymentTermsTab";
import type { TermsTabEdits } from "./EmploymentTermsTab";
import { KeyFacts } from "./KeyFacts";
import { personTabs } from "./moduleParts";
import { termsTabAccess } from "./termsTabAccess";
import type { useEmployeeDraft } from "./useEmployeeDraft";
import { VisitedPanel } from "./VisitedPanel";

type Props = {
  employee: EmployeePanel_EmployeeFragment;
  draft: ReturnType<typeof useEmployeeDraft>;
  canEdit: (key: string) => boolean;
  /** Whether the caller may open the Test permissions tab for this person. */
  canTest: boolean;
  /** Invites the person; null when acting as someone else, as inviting is the viewer's own business. */
  onInvite: (() => void) | null;
  edits: TermsTabEdits;
  /** The signed-in user's own employee, to show them their own terms; null without one. */
  viewerEmployeeId: string | null;
  /** The viewer's operations, which decide what the Employment terms tab offers. */
  operations: readonly string[];
  /** Whether the viewer reaches any of the person's document categories, from the panel's read. */
  showsDocuments: boolean;
};

/**
 * A person's tabs: an overview of key facts and the fields edited in place, then each module's own
 * tab, their documents, their terms and their history, each only when this person has it.
 */
export function EmployeeTabs({
  employee,
  draft,
  canEdit,
  canTest,
  onInvite,
  edits,
  viewerEmployeeId,
  operations,
  showsDocuments,
}: Props) {
  const { tab } = useSearch({ from: "/_authenticated/people/$employeeId" });
  const navigate = useNavigate({ from: "/people/$employeeId" });
  const person = { id: employee.id, firstName: employee.firstName };
  const tabParts = personTabs
    .useParts()
    .flat()
    .map((part) => ({ ...part, isShown: part.useShown(person) }));
  const moduleTabs = tabParts.filter(({ isShown }) => isShown !== false);
  // A tab that joined later would move the ones beside it, so the strip waits until all are known.
  const isUndecided = tabParts.some(({ isShown }) => isShown === undefined);
  // In panel order: the core's tabs around the modules' own, each only when this person has it.
  const shownTabs = [
    "overview",
    ...moduleTabs.map(({ id }) => id),
    ...(showsDocuments ? ["documents"] : []),
    ...(employee.employmentTerms ? ["terms"] : []),
    "history",
  ];
  const shown = shownTab(tab, shownTabs);
  const termsTab = termsTabAccess(operations);
  const { termsChange, weekEdit, partEdits } = edits;

  return (
    <Tabs
      value={shown}
      onValueChange={(value: string) => {
        // An edit with nothing picked closes with its tab; a changed one asks first.
        if (edits.changedCount === 0) edits.close();
        void navigate({ search: (previous) => ({ ...previous, tab: value }) });
      }}
      className="min-h-0 flex-1 gap-0"
    >
      <TabsList
        aria-label={t("people.panel.tabs", { name: `${employee.firstName} ${employee.lastName}` })}
        className={cn("subtle-scrollbar overflow-x-auto px-6 pt-1", isUndecided && "*:invisible")}
      >
        <TabsTab value="overview" className="pt-2 whitespace-nowrap">
          {t("people.panel.tab.overview")}
        </TabsTab>
        {moduleTabs.map(({ id, label }) => (
          <TabsTab key={id} value={id} className="pt-2 whitespace-nowrap">
            {label}
          </TabsTab>
        ))}
        {showsDocuments && (
          <TabsTab value="documents" className="pt-2 whitespace-nowrap">
            {t("people.panel.tab.documents")}
          </TabsTab>
        )}
        {employee.employmentTerms && (
          <TabsTab value="terms" className="pt-2 whitespace-nowrap">
            {t("people.panel.tab.terms")}
          </TabsTab>
        )}
        <TabsTab value="history" className="pt-2 whitespace-nowrap">
          {t("people.panel.tab.history")}
        </TabsTab>
      </TabsList>
      <VisitedPanel value="overview" shown={shown} className="flex flex-col gap-6">
        <KeyFacts
          startDate={employee.startDate ?? null}
          endDate={employee.endDate ?? null}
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
            draft.fieldErrors.email ? "invalid" : draft.changed.includes("email") ? "changed" : null
          }
          signIn={employee.signInStatus ? { status: employee.signInStatus, onInvite } : null}
        />

        <EmployeeDetails employee={employee} draft={draft} canEdit={canEdit} canTest={canTest} />
      </VisitedPanel>
      {moduleTabs.map(({ id, label, Component }) => (
        <VisitedPanel key={id} value={id} shown={shown} className="flex flex-col gap-6">
          <ModulePart
            name={`person tab ${id}`}
            loading={<Skeleton className="h-40 shrink-0 rounded-xl" />}
            failed={<ModulePartFailed title={label} />}
          >
            <Component employee={person} />
          </ModulePart>
        </VisitedPanel>
      ))}
      {showsDocuments && (
        <VisitedPanel value="documents" shown={shown} className="flex flex-col gap-6">
          <EmployeeDocuments employeeId={employee.id} />
        </VisitedPanel>
      )}
      {employee.employmentTerms && (
        <VisitedPanel value="terms" shown={shown}>
          <EmploymentTermsTab
            employeeId={employee.id}
            firstName={employee.firstName}
            viewerIsPerson={viewerEmployeeId === employee.id}
            linksToSettings={termsTab.linksToSettings}
            change={termsTab.change ? termsChange : null}
            weekEdit={termsTab.weekEdit ? weekEdit : null}
            partEdits={termsTab.partEdits ? partEdits : null}
          />
        </VisitedPanel>
      )}
      <VisitedPanel value="history" shown={shown}>
        <EmployeeHistory
          employeeId={employee.id}
          customFields={employee.fields.map(({ field }) => field)}
        />
      </VisitedPanel>
    </Tabs>
  );
}

const EMAIL_FIELD = EMPLOYEE_DESCRIPTION.fields.find((field) => field.key === "email")!;
