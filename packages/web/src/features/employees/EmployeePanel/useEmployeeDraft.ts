// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- A permission change needs resetStore(), not just the cache.
import { useApolloClient } from "@apollo/client/react";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { PayloadFailure, usePayloadMutation } from "@getbroccoli/web-sdk/data";

import {
  SetPermissionProfilesDocument,
  type SetPermissionProfilesMutation,
  UpdateEmployeeDocument,
  type UpdateEmployeeMutation,
  type CustomFieldType,
  type EmployeePanel_EmployeeFragment,
} from "@/__generated__/graphql";
import { forgetSession } from "@/apollo";
import { addHistoryLine } from "@/features/records";
import { t, type MessageKey } from "@/i18n";

import { type CustomField, customValues } from "./customFieldDescription";
import { changedFields, type EmployeeValues, INPUT_KEYS, toUpdateInput } from "./employeeDraft";
import { useLocationSavedToast } from "./useLocationSavedToast";
import { forgetEmployeeLists, forgetModuleParts } from "../cache";

/** Why the last save failed, for the edit bar: a removed employee or any other failure. */
export type SaveFailure = "removed" | "failed";

/**
 * The panel's unsaved edits of one employee: the changed values, the reason, and one save for
 * all of them. A refused or failed save keeps every edit.
 */
export function useEmployeeDraft(employee: EmployeePanel_EmployeeFragment) {
  const saved = valuesOf(employee);
  const customFields = employee.fields.map(({ field }) => field);
  const { edits, setEdits, edit, revert } = useEdits();
  const [reason, setReason] = useState("");
  const { saving, failure, reset, saveChanges } = useSaveEmployee(employee.id);
  const announceLocation = useLocationSavedToast({
    firstName: employee.firstName,
    periods: employee.employmentTerms?.periods ?? [],
  });
  const draft = mapEdits(edits, ({ value }) => value);
  const fieldErrors = mapEdits(edits, ({ error }) => error);
  const changed = changedFields(saved, draft);

  const cancel = () => {
    setEdits({});
    setReason("");
    reset();
  };

  const save = async () => {
    // The draft is what gets saved, so it stays still until the save ends.
    if (saving) return;
    setEdits((current) => mapEdits(current, ({ value }) => ({ value })));
    try {
      if (!(await saveChanges({ saved, draft, reason, customFields }))) return;
      if (draft.location && changed.includes("location")) announceLocation(draft.location);
      cancel();
    } catch (failed) {
      const messages = refusedFieldMessages(failed, customFields);
      if (!messages) return;
      setEdits((current) =>
        mapEdits(current, ({ value }, key) => ({ value, error: messages.get(key) })),
      );
    }
  };

  return {
    saved,
    draft,
    changed,
    reason,
    setReason,
    fieldErrors,
    failure,
    saving,
    edit,
    revert,
    cancel,
    save,
  };
}

/**
 * Saves an employee's changed fields, then their permission profile, so a refused field leaves
 * the profile unsaved with the rest. A refused save rejects with a `PayloadFailure`.
 * Discarded saves finish their writes but return false, without affecting the current draft.
 */
function useSaveEmployee(employeeId: string) {
  const apolloClient = useApolloClient();
  const router = useRouter();
  const { me } = useRouteContext({ from: "/_authenticated" });
  const [updateEmployee] = usePayloadMutation(UpdateEmployeeDocument, {
    // The saved employee updates in the cache by itself; its new line joins its history, and
    // what modules show of them, such as allowances after a new start date, and employee lists
    // are read again. A refused or unchanged save writes no line and changes nothing.
    update: (cache, { data }) => {
      const line = data?.employees.update.historyLine;
      if (!line) return;
      addHistoryLine(cache, { recordType: "EMPLOYEE", recordId: employeeId, line });
      forgetModuleParts(cache, employeeId);
      forgetEmployeeLists(cache);
    },
  });
  const [setPermissionProfiles] = usePayloadMutation(SetPermissionProfilesDocument, {
    update: (cache, { data }) => {
      const line = data?.employees.setPermissionProfiles.historyLine;
      if (!line) return;
      addHistoryLine(cache, { recordType: "EMPLOYEE", recordId: employeeId, line });
      // What a module shows may hang on their profiles, such as who may book their time off.
      forgetModuleParts(cache, employeeId);
    },
  });
  const [state, setState] = useState<{ saving: boolean; failure: SaveFailure | null }>({
    saving: false,
    failure: null,
  });
  // Both mutations belong to one save; only its current lifetime may update the draft.
  const latestSave = useRef(0);
  return {
    ...state,
    reset: () => {
      latestSave.current++;
      setState({ saving: false, failure: null });
    },
    saveChanges: async ({ saved, draft, reason, customFields }: SaveInput) => {
      const thisSave = ++latestSave.current;
      let failure: SaveFailure | null = null;
      setState({ saving: true, failure: null });
      try {
        const changed = changedFields(saved, draft);
        if (changed.some((key) => key !== "permissionProfiles")) {
          await updateEmployee({
            variables: {
              input: toUpdateInput(employeeId, saved, draft, reason, customFields),
            },
          });
        }
        if (changed.includes("permissionProfiles")) {
          const changeReason = reason.trim() || null;
          const profiles = (draft.permissionProfiles ?? "").split(",");
          await setPermissionProfiles({
            variables: { input: { id: employeeId, profiles, changeReason } },
          });
          // Changing the caller's access needs fresh route permissions before refetching.
          if (me.employee?.id === employeeId) {
            forgetSession();
            await router.invalidate();
            await apolloClient.resetStore().catch(() => undefined);
          }
        }
        return thisSave === latestSave.current;
      } catch (failed) {
        if (thisSave !== latestSave.current) return false;
        const refused =
          failed instanceof PayloadFailure ? (failed.payloadError as SaveError) : null;
        failure =
          refused?.__typename === "NotFoundError"
            ? "removed"
            : refused?.__typename === "InvalidInputError"
              ? null
              : "failed";
        throw failed;
      } finally {
        if (thisSave === latestSave.current) setState({ saving: false, failure });
      }
    },
  };
}

/** The unsaved fields, with an edit that replaces one and a revert that drops it. */
function useEdits() {
  const [edits, setEdits] = useState<Edits>({});
  // A new value replaces the field's edit, and with it the error the last save gave it.
  const edit = (key: string, value: string) =>
    setEdits((current) => ({ ...current, [key]: { value } }));
  const revert = (key: string) =>
    setEdits((current) => {
      const rest = { ...current };
      delete rest[key];
      return rest;
    });
  return { edits, setEdits, edit, revert };
}

/** The unsaved fields: each new value, and why the last save refused it until it changes. */
type Edits = Partial<Record<string, { value: string; error?: string }>>;

function mapEdits<Result>(
  edits: Edits,
  map: (edit: { value: string; error?: string }, key: string) => Result,
): Partial<Record<string, Result>> {
  return Object.fromEntries(
    Object.entries(edits).flatMap(([key, edit]) => (edit ? [[key, map(edit, key)]] : [])),
  );
}

function valuesOf(employee: EmployeePanel_EmployeeFragment): EmployeeValues {
  const {
    firstName,
    lastName,
    email,
    jobTitle,
    location,
    department,
    managerId,
    startDate,
    endDate,
    permissionProfiles,
  } = employee;
  return {
    firstName,
    lastName,
    email,
    jobTitle: jobTitle ?? null,
    location: location?.id ?? null,
    department: department?.id ?? null,
    manager: managerId ?? null,
    startDate: startDate ?? null,
    endDate: endDate ?? null,
    permissionProfiles: permissionProfiles?.join(",") ?? null,
    ...customValues(employee.fields),
  };
}

/** Each refused field's message by its draft field, or null when the save failed otherwise. */
function refusedFieldMessages(
  failed: unknown,
  customFields: readonly CustomField[],
): Map<string, string> | null {
  const refused = failed instanceof PayloadFailure ? (failed.payloadError as SaveError) : null;
  if (refused?.__typename !== "InvalidInputError") return null;
  const typeOf = (field: string) => customFields.find(({ id }) => id === field)?.type;
  return new Map(
    refused.fields.map(({ field, code, message }) => [
      draftKey(field),
      typeOf(field) ? customFieldMessage(typeOf(field)!, code) : fieldMessage(field, code, message),
    ]),
  );
}

type SaveInput = {
  saved: EmployeeValues;
  draft: Partial<EmployeeValues>;
  reason: string;
  customFields: readonly CustomField[];
};

type SaveError =
  | UpdateEmployeeMutation["employees"]["update"]["error"]
  | SetPermissionProfilesMutation["employees"]["setPermissionProfiles"]["error"];

/** The draft field an input field's error belongs to. */
function draftKey(field: string): string {
  return Object.entries(INPUT_KEYS).find(([, input]) => input === field)?.[0] ?? field;
}

/** Why a person's field was refused; the server's `message` names the manager who has left. */
export function fieldMessage(field: string, code: string, message?: string | null): string {
  if (code === "left" && message) return message;
  if (field === "locationId" && code === "not_found") {
    return t("people.panel.error.locationNotFound");
  }
  if (field === "departmentId" && code === "not_found") {
    return t("people.panel.error.departmentNotFound");
  }
  return t(FIELD_MESSAGES[code] ?? "people.panel.error.invalid");
}

/** Why a custom field's value was refused, by its type and the refusal's code. */
export function customFieldMessage(type: CustomFieldType, code: string): string {
  if (code === "invalid" && type === "NUMBER") return t("people.panel.error.number");
  if (code === "not_found" && type === "CHOICE") return t("people.panel.error.optionNotFound");
  return t(CUSTOM_FIELD_MESSAGES[code] ?? FIELD_MESSAGES[code] ?? "people.panel.error.invalid");
}

const CUSTOM_FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  unknown: "people.panel.error.fieldGone",
};

const FIELD_MESSAGES: Partial<Record<string, MessageKey>> = {
  required: "people.panel.error.required",
  too_long: "people.panel.error.tooLong",
  taken: "people.panel.error.taken",
  not_found: "people.panel.error.managerNotFound",
  self: "people.panel.error.managerSelf",
  loop: "people.panel.error.managerLoop",
  before_start: "people.panel.error.endBeforeStart",
  after_end: "people.panel.error.startAfterEnd",
};
