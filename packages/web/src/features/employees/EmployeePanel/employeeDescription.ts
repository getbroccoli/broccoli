import type { ModuleProfile } from "@/features/invites";
import { dateText, type RecordDescription } from "@/features/records";
import { t } from "@/i18n";

import { type CustomField, customRecordFields } from "./customFieldDescription";
import { documentChangeSentence } from "./documentHistoryText";
import type { EmployeeFieldKey } from "./employeeDraft";
import { employeeChangeSentence } from "./employeeHistoryText";
import { isCustomProfileKey } from "../customProfileKey";
import { DepartmentPicker } from "../DepartmentPicker";
import { EmployeePicker } from "../EmployeePicker";
import { LocationPicker } from "../LocationPicker";
import { PermissionProfilePicker } from "./PermissionProfilePicker";

const SIGN_IN_LABELS: Partial<Record<string, string>> = {
  NOT_INVITED: t("invites.state.notInvited"),
  INVITED: t("invites.state.pending"),
  JOINED: t("invites.state.joined"),
};

const PROFILE_LABELS: Partial<Record<string, string>> = {
  EMPLOYEE: t("people.panel.permissionProfile.employee"),
  ADMIN: t("people.panel.permissionProfile.admin"),
  OWNER: t("people.panel.permissionProfile.owner"),
};

/** The employee's fields, by panel section, as the panel and its history show them. */
export const EMPLOYEE_DESCRIPTION = {
  titleField: "firstName",
  changedAs: employeeChangeSentence,
  lineAs: documentChangeSentence,
  fields: [
    textField("jobTitle", "people.panel.section.job"),
    {
      key: "location",
      label: t("people.panel.field.location"),
      section: t("people.panel.section.job"),
      editor: LocationPicker,
      // History shows the location's name stored with the id; the panel looks the id up itself.
      format: (id) => id,
    },
    {
      key: "department",
      label: t("people.panel.field.department"),
      section: t("people.panel.section.job"),
      editor: DepartmentPicker,
      // History shows the department's name stored with the id; the panel looks the id up itself.
      format: (id) => id,
    },
    {
      key: "manager",
      label: t("people.panel.field.manager"),
      section: t("people.panel.section.job"),
      editor: EmployeePicker,
      // History shows the manager's name stored with the id; the panel looks the id up itself.
      format: (id) => id,
    },
    {
      key: "startDate",
      label: t("people.panel.field.startDate"),
      section: t("people.panel.section.job"),
      editor: "date",
      format: dateText,
    },
    {
      key: "endDate",
      label: t("people.panel.field.endDate"),
      section: t("people.panel.section.job"),
      editor: "date",
      hint: t("people.panel.field.endDate.hint"),
      clearLabel: t("people.panel.field.endDate.clear"),
      format: dateText,
    },
    // The panel edits the work email in its key facts, not among these sections.
    {
      key: "email",
      label: t("people.panel.field.email"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    textField("firstName", "people.panel.section.personal"),
    textField("lastName", "people.panel.section.personal"),
    {
      key: "permissionProfiles",
      label: t("people.panel.field.permissionProfiles"),
      section: t("people.panel.section.access"),
      editor: PermissionProfilePicker,
      format: (value) => formatProfiles(value, undefined),
    },
    {
      key: "signIn",
      label: t("people.panel.field.signIn"),
      section: t("people.panel.section.access"),
      editor: "text",
      format: (value) => SIGN_IN_LABELS[value] ?? value,
      historyOnly: true,
    },
    // A document's history line holds its id as the value and its name or category as the label.
    {
      key: "document",
      label: t("people.panel.history.document"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    // A bank details line holds no values; history only says they changed.
    {
      key: "bankDetails",
      label: t("people.bankDetails.title"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    {
      key: "documentCategory",
      label: t("people.panel.history.documentCategory"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    {
      key: "documentVisibility",
      label: t("people.panel.history.documentVisibility"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
    {
      key: "documentFolder",
      label: t("people.panel.history.documentFolder"),
      editor: "text",
      format: (value) => value,
      historyOnly: true,
    },
  ],
} satisfies RecordDescription;

/** The employee's description in history, their custom fields by the keys history gives them. */
export function employeeHistoryDescription(
  customFields: readonly CustomField[],
  moduleProfiles: readonly ModuleProfile[] | undefined,
): RecordDescription {
  const { fields } = employeeDescriptionWith(customFields, moduleProfiles);
  const custom = new Set(customFields.map(({ id }) => id));
  return {
    ...EMPLOYEE_DESCRIPTION,
    fields: fields.map((field) =>
      custom.has(field.key) ? { ...field, key: `fields.${field.key}` } : field,
    ),
  };
}

/**
 * The employee's description with their custom fields after the built-in ones, naming module
 * profiles by their labels.
 */
export function employeeDescriptionWith(
  customFields: readonly CustomField[],
  moduleProfiles: readonly ModuleProfile[] | undefined,
): RecordDescription {
  const fields = EMPLOYEE_DESCRIPTION.fields.map((field) =>
    field.key === "permissionProfiles"
      ? { ...field, format: (value: string) => formatProfiles(value, moduleProfiles) }
      : field,
  );
  return { ...EMPLOYEE_DESCRIPTION, fields: [...fields, ...customRecordFields(customFields)] };
}

/** Profiles by their labels; the panel holds "EMPLOYEE,ADMIN", history "EMPLOYEE, ADMIN". */
function formatProfiles(
  value: string,
  moduleProfiles: readonly ModuleProfile[] | undefined,
): string {
  return value
    .split(",")
    .map((key) => profileLabel(key.trim(), moduleProfiles))
    .join(", ");
}

/** History outlives a custom profile, so one missing from the loaded profiles was deleted. */
function profileLabel(key: string, moduleProfiles: readonly ModuleProfile[] | undefined): string {
  return (
    PROFILE_LABELS[key] ??
    moduleProfiles?.find(({ id }) => id === key)?.label ??
    (moduleProfiles && isCustomProfileKey(key) ? t("people.panel.permissionProfile.deleted") : key)
  );
}

function textField(
  key: EmployeeFieldKey,
  section: "people.panel.section.job" | "people.panel.section.personal",
): RecordDescription["fields"][number] {
  return {
    key,
    label: t(`people.panel.field.${key}`),
    section: t(section),
    editor: "text",
    format: (value) => value,
  };
}
