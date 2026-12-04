import type { OptionalModule } from "@broccoli/api";
import type { CustomFieldDeclaration } from "@broccoli/sdk/customFields";
import { defineModule, SDK_VERSION } from "@broccoli/sdk/module";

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

export function exampleFieldsModule(fields = EXAMPLE_FIELDS): OptionalModule {
  return {
    definition: defineModule({
      id: "example",
      version: "1.0.0",
      sdkRange: SDK_VERSION,
      dependsOn: [],
      create: () => ({ name: "example", fields }),
    }),
  };
}
