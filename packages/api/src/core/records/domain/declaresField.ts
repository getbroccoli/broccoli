import type { CustomFieldDeclaration } from "@getbroccoli/sdk/customFields";
import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";

/** Whether a module's declarations add `field` to the record type, named by its key or its GraphQL type. */
export function declaresField(
  declarations: readonly CustomFieldDeclaration[] | undefined,
  recordType: string,
  registration: RecordTypeRegistration,
  field: string,
): boolean {
  return (
    declarations?.some(
      ({ id, on }) => id === field && (on === registration.graphqlType || on === recordType),
    ) === true
  );
}
