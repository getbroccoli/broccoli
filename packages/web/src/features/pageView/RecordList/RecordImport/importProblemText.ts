import { t } from "@/i18n";

import type { ImportProblem } from "./recordImportApi";

/**
 * A row's problem as a short sentence naming its field by label, or the record type's own refusal.
 * A pill reads as a label, so that refusal loses its full stop.
 */
export function importProblemText(
  { field, code, text }: ImportProblem,
  labels: Readonly<Record<string, string>>,
): string {
  const label = field ? (labels[field] ?? field) : "";
  const params = { field: label, lowerField: label.toLowerCase(), cell: text };
  const refusal = { ...params, cell: text.replace(/\.$/, "") };
  switch (code) {
    case "REQUIRED_VALUE_MISSING":
      return t("records.import.problem.required", params);
    case "UNKNOWN_OPTION":
      return t("records.import.problem.unknownOption", params);
    case "INVALID_NUMBER":
      return t("records.import.problem.number", params);
    case "INVALID_MONEY":
      return t("records.import.problem.money", params);
    case "INVALID_CURRENCY":
      return t("records.import.problem.currency", params);
    case "INVALID_DATE":
      return t("records.import.problem.date", params);
    case "INVALID_FLAG":
      return t("records.import.problem.flag", params);
    case "LINKED_RECORD_NOT_FOUND":
      return t("records.import.problem.unknownOption", params);
    case "LINKED_RECORD_AMBIGUOUS":
      return t("records.import.problem.ambiguous", params);
    case "PERSON_NOT_FOUND":
      return t("records.import.problem.person");
    case "RECORD_REFUSED":
      return refusal.cell || t("records.import.problem.notCreated");
    case "LINKED_RECORD_REFUSED":
      return text
        ? t("records.import.problem.linkedRefusedBecause", refusal)
        : t("records.import.problem.linkedRefused", params);
    case "CUSTOM_FIELD_REFUSED":
      return text
        ? t("records.import.problem.customFieldBecause", refusal)
        : t("records.import.problem.customField", params);
    case "CUSTOM_FIELDS_NOT_SAVED":
      return text
        ? t("records.import.problem.customFieldsBecause", refusal)
        : t("records.import.problem.customFields");
  }
}
