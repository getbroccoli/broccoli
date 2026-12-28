import type { RecordTypeRegistration } from "@getbroccoli/sdk/records";
import type { PageSpec } from "@getbroccoli/web-sdk/pages";

import { UNREACHED } from "../../processes";

/**
 * Why a button cannot create its record: the page's module does not reach the type, the type
 * leaves creating to its module, or the press gives a field the type's `create` does not take.
 */
export function createRecordProblem(
  spec: PageSpec,
  registrationOf: (recordType: string) => RecordTypeRegistration | undefined,
): string | null {
  for (const [key, element] of Object.entries(spec.elements)) {
    const press = element.on?.press;
    if (press?.action !== "createRecord") continue;
    const { recordType, values } = press.params;
    const registration = registrationOf(recordType);
    if (!registration) return `element ${key} creates a record of type ${recordType}, ${UNREACHED}`;
    const creates = `element ${key} creates a ${registration.port?.label ?? recordType}`;
    const { create } = registration;
    if (!create) return `${creates}, but ${recordType} declares no create`;
    const field = givenFields(spec, values).find((name) => !create.fields.includes(name));
    if (field !== undefined)
      return `${creates} with field ${field}, which its create does not take`;
  }
  return null;
}

/** The fields a press gives: those it names, or those of the forms that write the state it reads. */
function givenFields(spec: PageSpec, values: Readonly<Record<string, unknown>>): string[] {
  if (typeof values.$state !== "string") return Object.keys(values);
  return Object.values(spec.elements).flatMap(({ type, props }) => {
    if (type === "RecordForm" && props.state.$bindState === values.$state) return props.fields;
    if (type === "InputForm" && props.state.$bindState === values.$state)
      return props.inputs.map(({ name }) => name);
    return [];
  });
}
