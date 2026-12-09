import type { OptionalModule } from "@getbroccoli/api";
import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import { defineModule, SDK_VERSION } from "@getbroccoli/sdk/module";
import type { ModuleGrant } from "@getbroccoli/sdk/security";

export const EXAMPLE_FIELDS: CustomFieldDeclaration[] = [
  {
    id: "example.territory",
    on: "Employee",
    type: "choice",
    label: "Territory",
    inList: true,
    position: 10,
    options: [
      { id: "north", label: "North", position: 10 },
      { id: "south", label: "South", position: 20 },
      { id: "west", label: "West", position: 30, active: false },
    ],
  },
  { id: "example.quota", on: "Employee", type: "number", label: "Quota", position: 20 },
  { id: "example.renewalDate", on: "Employee", type: "date", label: "Renewal date", position: 30 },
  { id: "example.remote", on: "Employee", type: "boolean", label: "Works remotely", position: 40 },
  {
    id: "example.accountOwner",
    on: "Employee",
    type: "person",
    label: "Account owner",
    position: 50,
  },
  { id: "example.badgeName", on: "Employee", type: "text", label: "Badge name", position: 60 },
  { id: "example.dealValue", on: "Task", type: "number", label: "Deal value", position: 10 },
];

export const EXAMPLE_SALARY: CustomFieldDeclaration = {
  id: "example.salary",
  on: "Employee",
  type: "number",
  label: "Salary",
  position: 70,
  sensitive: true,
};

/** A sensitive field no module grant names, so only a profile naming it reaches it. */
export const EXAMPLE_NATIONAL_INSURANCE: CustomFieldDeclaration = {
  id: "example.nationalInsuranceNumber",
  on: "Employee",
  type: "text",
  label: "National Insurance number",
  position: 80,
  sensitive: true,
};

export const EXAMPLE_GRANTS: ModuleGrant[] = [
  {
    profile: "ADMIN",
    key: "example.salary.manage.all",
    object: "employee",
    actions: ["read", "update"],
    scope: "all",
    sensitiveFields: [EXAMPLE_SALARY.id],
  },
  {
    profile: "EMPLOYEE",
    key: "example.salary.read.reports",
    object: "employee",
    actions: ["read"],
    scope: "all_reports",
    sensitiveFields: [EXAMPLE_SALARY.id],
  },
];

export const SALARY_READ_SELF: ModuleGrant = {
  ...EXAMPLE_GRANTS[1]!,
  key: "example.salary.read.self",
  scope: "self",
};

export function exampleFieldsModule(
  fields = EXAMPLE_FIELDS,
  grants: ModuleGrant[] = [],
): OptionalModule {
  return {
    definition: defineModule({
      id: "example",
      version: "1.0.0",
      sdkRange: SDK_VERSION,
      dependsOn: [],
      create: () => ({ name: "example", fields, grants }),
    }),
  };
}
