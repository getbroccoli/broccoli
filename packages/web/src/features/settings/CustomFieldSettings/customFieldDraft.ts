import type {
  CustomFieldCreateInput,
  CustomFieldOptionInput,
  CustomFieldType,
  CustomFieldUpdateInput,
} from "@/__generated__/graphql";

/** One option as the drawers edit it: its id is null until the field is saved. */
export type CustomFieldOptionDraft = { id: string | null; label: string; active: boolean };

/** A custom field as its drawers edit it; position is null until the field is saved. */
export type CustomFieldDraft = {
  type: string;
  label: string;
  position: number | null;
  inList: boolean;
  active: boolean;
  options: CustomFieldOptionDraft[];
};

/** A saved field the draft starts from. */
export type SavedCustomField = {
  id: string;
  type: string;
  label: string;
  position: number;
  inList: boolean;
  active: boolean;
  options: readonly { id: string; label: string; active: boolean }[];
};

/** The draft of a new field. */
export const NEW_CUSTOM_FIELD_DRAFT: CustomFieldDraft = {
  type: "TEXT",
  label: "",
  position: null,
  inList: false,
  active: true,
  options: [],
};

/** The draft of a saved field, with its options as they stand. */
export function customFieldDraftOf(saved: SavedCustomField): CustomFieldDraft {
  return {
    type: saved.type,
    label: saved.label,
    position: saved.position,
    inList: saved.inList,
    active: saved.active,
    options: saved.options.map(({ id, label, active }) => ({ id, label, active })),
  };
}

/** The create input, with option labels only for a choice. */
export function customFieldCreateInput(
  recordType: string,
  draft: CustomFieldDraft,
): CustomFieldCreateInput {
  return {
    recordType,
    // The drawer's Type select offers exactly the enum's values.
    type: draft.type as CustomFieldType,
    label: draft.label,
    inList: draft.inList,
    ...(draft.type === "CHOICE" && {
      options: draft.options.map(({ label }) => ({ label })),
    }),
  };
}

/** The update input of the parts that changed, or null when the draft matches the saved field. */
export function customFieldUpdateInput(
  saved: SavedCustomField,
  draft: CustomFieldDraft,
): CustomFieldUpdateInput | null {
  const changes: CustomFieldUpdateInput = { id: saved.id };
  let changed = false;
  if (draft.label.trim() !== saved.label.trim()) {
    changes.label = draft.label;
    changed = true;
  }
  if (draft.position !== saved.position) {
    changes.position = draft.position ?? saved.position;
    changed = true;
  }
  if (draft.inList !== saved.inList) {
    changes.inList = draft.inList;
    changed = true;
  }
  if (draft.active !== saved.active) {
    changes.active = draft.active;
    changed = true;
  }
  if (!sameOptions(saved.options, draft.options)) {
    changes.options = draft.options.map((option): CustomFieldOptionInput =>
      option.id === null
        ? { label: option.label, active: option.active }
        : { id: option.id, label: option.label, active: option.active },
    );
    changed = true;
  }
  return changed ? changes : null;
}

/** Whether a new field can be saved: it needs a label with more than spaces. */
export function canSaveNew(draft: CustomFieldDraft): boolean {
  return draft.label.trim() !== "";
}

/** Whether two drafts hold the same values, so a drawer knows it has nothing to discard. */
export function sameDraft(left: CustomFieldDraft, right: CustomFieldDraft): boolean {
  return (
    left.type === right.type &&
    left.label === right.label &&
    left.position === right.position &&
    left.inList === right.inList &&
    left.active === right.active &&
    sameOptions(left.options, right.options)
  );
}

/** Whether the saved options and the draft's are the same options in the same order. */
function sameOptions(
  saved: readonly { id: string | null; label: string; active: boolean }[],
  draft: readonly CustomFieldOptionDraft[],
): boolean {
  return (
    saved.length === draft.length &&
    saved.every(
      (option, index) =>
        option.id === draft[index]?.id &&
        option.label === draft[index]?.label &&
        option.active === draft[index]?.active,
    )
  );
}
