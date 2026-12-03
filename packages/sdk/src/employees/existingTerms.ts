import { invalidInput } from "../applicationError";
import { parseUuid } from "../uuid";
import type { TrustedEmployees } from "./employeesHandle";

/** The terms acted on; refuses terms that do not exist as invalid input. */
export async function existingTerms(
  employees: Pick<TrustedEmployees, "readTermsMemberIds">,
  id: string,
): Promise<string> {
  const termsId = parseUuid(id);
  if (!termsId || !(await employees.readTermsMemberIds([termsId])).has(termsId)) {
    throw invalidInput([{ field: "termsId", code: "not_found" }]);
  }
  return termsId;
}
