import { Link, useNavigate } from "@tanstack/react-router";
import { isFieldShown } from "@getbroccoli/sdk/customFields";
import { useCache } from "@getbroccoli/web-sdk/data";
import { companyToday } from "@getbroccoli/web-sdk/terms";

import type { EmployeePanel_EmployeeFragment } from "@/__generated__/graphql";
import { useModuleProfiles } from "@/features/invites";
import { EditableField } from "@/features/records";
import { t } from "@/i18n";

import { cachedDepartmentName, cachedEmployeeName, cachedLocationName } from "../cache";
import { useCustomFieldPeople } from "../useCustomFieldPeople";
import { BankDetailsCard } from "./BankDetailsCard";
import { PersonField } from "./PersonField";
import { employeeDescriptionWith } from "./employeeDescription";
import { termsPeriodsOn } from "./EmploymentTermsTab";
import type { useEmployeeDraft } from "./useEmployeeDraft";

type Props = {
  employee: EmployeePanel_EmployeeFragment;
  draft: ReturnType<typeof useEmployeeDraft>;
  canEdit: (key: string) => boolean;
  /** Whether the caller may open the Test permissions tab for this person. */
  canTest: boolean;
};

/** The person's fields in their sections, each edited in place. */
export function EmployeeDetails({ employee, draft, canEdit, canTest }: Props) {
  const cache = useCache();
  const moduleProfiles = useModuleProfiles();
  const access = t("people.panel.section.access");
  // The draft holds the manager's id; the panel shows their name.
  // The Access section stays for the test link when the Permissions field hides.
  const fields = employeeDescriptionWith(
    employee.fields.map(({ field }) => field),
    moduleProfiles,
  )
    .fields.filter((field) => !("historyOnly" in field))
    .map((field) =>
      field.key === "manager"
        ? { ...field, format: (id: string) => cachedEmployeeName(cache, id) ?? id }
        : field.key === "location"
          ? { ...field, format: (id: string) => cachedLocationName(cache, id) ?? id }
          : field.key === "department"
            ? { ...field, format: (id: string) => cachedDepartmentName(cache, id) ?? id }
            : field,
    );
  const sections = Map.groupBy(fields, (field) => field.section);
  const people = employee.fields.filter(({ field }) => field.type === "PERSON");
  const personFields = new Set(people.map(({ field }) => field.id));
  const customFields = new Map(employee.fields.map(({ field }) => [field.id, field]));
  // A custom field shows by the values as edited, so changing its controlling field shows or hides it at once.
  const current = { ...draft.saved, ...draft.draft };
  // The names of the people custom fields hold, in one read.
  useCustomFieldPeople(people.map(({ valueJson }) => valueJson as string | null));
  const terms =
    employee.employmentTerms &&
    termsPeriodsOn(employee.employmentTerms.periods, companyToday()).current;

  return (
    <section aria-labelledby="employee-details" className="flex flex-col gap-2">
      <h2
        id="employee-details"
        className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
      >
        {t("people.panel.section.details")}
      </h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] items-start gap-4">
        {[...sections]
          .filter(([section]) => section !== access || employee.permissionProfiles || canTest)
          .map(([section, sectionFields]) => (
            <section
              key={section}
              aria-label={section}
              className="overflow-hidden rounded-xl border border-border"
            >
              <h3 className="border-b border-border/60 bg-sidebar px-3 py-2 text-[13px] font-medium">
                {section}
              </h3>
              {sectionFields
                .filter(
                  (field) =>
                    (field.key !== "permissionProfiles" || employee.permissionProfiles) &&
                    // The server hides the date from colleagues; a "—" would say there is none.
                    (field.key !== "endDate" || employee.endDate || canEdit("endDate")) &&
                    isFieldShown(customFields.get(field.key) ?? {}, current),
                )
                .map((field) => {
                  const key = field.key;
                  const Row = personFields.has(key) ? PersonField : EditableField;
                  return (
                    <Row
                      key={key}
                      field={field}
                      recordId={employee.id}
                      saved={draft.saved[key] ?? null}
                      draft={draft.draft[key]}
                      error={draft.fieldErrors[key]}
                      disabled={draft.saving}
                      readOnly={!canEdit(key)}
                      onEdit={(value) => draft.edit(key, value)}
                      onRevert={() => draft.revert(key)}
                    />
                  );
                })}
              {section === access && canTest && (
                <TestLink employeeId={employee.id} name={employee.firstName} />
              )}
              {section === t("people.panel.section.job") && terms && (
                <TermsRow name={terms.termsName} />
              )}
            </section>
          ))}
        {employee.bankDetails && (
          <BankDetailsCard employee={employee} details={employee.bankDetails} />
        )}
      </div>
    </section>
  );
}

type TestLinkProps = {
  employeeId: string;
  name: string;
};

/** Links from a person's panel to testing what their profiles give them. */
function TestLink({ employeeId, name }: TestLinkProps) {
  return (
    <div className="px-3 py-2 text-[13px]">
      <Link
        to="/settings/permissions"
        search={{ tab: "test", person: employeeId }}
        className="underline decoration-border underline-offset-3"
      >
        {t("settings.permissions.test.link", { name })}
      </Link>
    </div>
  );
}

type TermsRowProps = {
  name: string;
};

/** The job section's row that opens the person's employment terms. */
function TermsRow({ name }: TermsRowProps) {
  const navigate = useNavigate({ from: "/people/$employeeId" });

  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 px-3 py-2 text-[13px]">
      <span className="text-muted-foreground">{t("people.panel.field.employmentTerms")}</span>
      <button
        type="button"
        className="ml-1.5 justify-self-start underline decoration-border underline-offset-3"
        onClick={() => void navigate({ search: (previous) => ({ ...previous, tab: "terms" }) })}
      >
        {name}
      </button>
    </div>
  );
}
