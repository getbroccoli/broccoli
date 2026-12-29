import { ApplicationError } from "@getbroccoli/sdk";
import type {
  RecordExportRegistration,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { type RecordExportFormats, registrationOf } from "../domain";
import { portGranted } from "./recordPortService";

/** The registered formats and the record types they export. */
export interface RecordExportSources {
  formats: RecordExportFormats;
  registry: RecordTypeRegistry;
}

/** The type's formats the caller may use, in the order their modules register them. */
export async function usableFormatsOf(
  ctx: SecurityContext,
  { formats, registry }: RecordExportSources,
  recordType: RecordType,
): Promise<[string, RecordExportRegistration][]> {
  const own = Object.entries(formats).filter(([, format]) => format.recordType === recordType);
  if (own.length === 0 || !(await mayRead(ctx, registry, recordType))) return [];
  const allowed = await Promise.all(own.map(async ([, format]) => isAllowed(ctx, format)));
  return own.filter((_, index) => allowed[index]);
}

/** The named format; refuses one that is not registered or that the caller may not use. */
export async function usableFormat(
  ctx: SecurityContext,
  { formats, registry }: RecordExportSources,
  name: string,
): Promise<RecordExportRegistration> {
  const format = Object.hasOwn(formats, name) ? formats[name]! : null;
  if (!format) throw new ApplicationError("NOT_FOUND", "This export format is gone.");
  if (!(await mayRead(ctx, registry, format.recordType)) || !(await isAllowed(ctx, format))) {
    throw new ApplicationError("FORBIDDEN", "You cannot export these records in this format.");
  }
  return format;
}

async function isAllowed(ctx: SecurityContext, format: RecordExportRegistration): Promise<boolean> {
  return format.allowed ? format.allowed(ctx) : true;
}

/** Whether the caller has a read grant on the type; each record is checked when it goes out. */
async function mayRead(
  ctx: SecurityContext,
  registry: RecordTypeRegistry,
  recordType: RecordType,
): Promise<boolean> {
  const registration = registeredType(registry, recordType);
  // A type read by its own rule and without a port has no grants to look at.
  if (!("permissions" in registration) && !registration.port) return true;
  return portGranted(ctx, recordType, registration, "read");
}

/** The type's registration, which the startup check made every format's type have. */
export function registeredType(
  registry: RecordTypeRegistry,
  recordType: RecordType,
): RecordTypeRegistration {
  return registrationOf(registry, recordType)!;
}
