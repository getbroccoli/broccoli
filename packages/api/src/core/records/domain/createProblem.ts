import type { RecordPort, RecordTypeRegistration } from "@getbroccoli/sdk/records";

/** Why Broccoli can't create the type's records from the fields its `create` names, or null. */
export function createProblem({ create, port }: RecordTypeRegistration): string | null {
  if (!create) return null;
  if (!port?.storage) return "declares create, so its port must declare storage";
  for (const name of create.fields) {
    const field = port.fields.find((candidate) => candidate.name === name);
    if (!field) return `creates records with ${name}, which is not one of its fields`;
    if (field.kind === "datetime" || field.formula !== undefined) {
      return `creates records with ${name}, which nobody can fill in`;
    }
    if (!hasColumn(port, name)) {
      return `creates records with ${name}, which has no column in its storage`;
    }
  }
  return null;
}

/** Whether the port's storage names the field's column, or both columns of a money field. */
export function hasColumn({ fields, storage }: RecordPort, name: string): boolean {
  if (fields.find((field) => field.name === name)?.kind === "money") {
    const pair = storage?.money?.[name];
    return Boolean(pair?.minor && pair.currency);
  }
  return storage?.columns[name] !== undefined;
}
