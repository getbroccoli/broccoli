import { useNavigate } from "@tanstack/react-router";
import { useCache } from "@broccoli/web-sdk/data";
import { companyToday } from "@broccoli/web-sdk/terms";

import type { EmployeePanel_EmployeeFragment } from "@/__generated__/graphql";
import { useModuleProfiles } from "@/features/invites";
import { EditableField } from "@/features/records";
import { t } from "@/i18n";

import { cachedDepartmentName, cachedEmployeeName, cachedLocationName } from "../cache";
import { useCustomFieldPeople } from "../useCustomFieldPeople";
import { PersonField } from "./PersonField";
import { employeeDescriptionWith } from "./employeeDescription";
import { termsPeriodsOn } from "./EmploymentTermsTab";
import type { useEmployeeDraft } from "./useEmployeeDraft";

type Props = {
  employee: EmployeePanel_EmployeeFragment;
  draft: ReturnType<typeof useEmployeeDraft>;
  canEdit: (key: string) => boolean;
};

/** The person's fields in their sections, each edited in place. */
export function EmployeeDetails({ employee, draft, canEdit }: Props) {
  const cache = useCache();
  const moduleProfiles = useModuleProfiles();
  // The draft holds the manager's id; the panel shows their name.
  // Permissions show only for someone who signs in.
  const fields = employeeDescriptionWith(
    employee.fields.map(({ field }) => field),
    moduleProfiles,
  )
    .fields.filter((field) => !("historyOnly" in field))
    .filter((field) => field.key !== "permissionProfiles" || employee.permissionProfiles)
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
  // The names of the people custom fields hold, in one read.
  useCustomFieldPeople(people.map(({ valueJson }) => valueJson as string | null));
  const navigate = useNavigate({ from: "/people/$employeeId" });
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
        {[...sections].map(([section, fields]) => (
          <section
            key={section}
            aria-label={section}
            className="overflow-hidden rounded-xl border border-border"
          >
            <h3 className="border-b border-border/60 bg-sidebar px-3 py-2 text-[13px] font-medium">
              {section}
            </h3>
            {fields.map((field) => {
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
            {section === t("people.panel.section.job") && terms && (
              <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3 px-3 py-2 text-[13px]">
                <span className="text-muted-foreground">
                  {t("people.panel.field.employmentTerms")}
                </span>
                <button
                  type="button"
                  className="ml-1.5 justify-self-start underline decoration-border underline-offset-3"
                  onClick={() =>
                    void navigate({ search: (previous) => ({ ...previous, tab: "terms" }) })
                  }
                >
                  {terms.termsName}
                </button>
              </div>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}
