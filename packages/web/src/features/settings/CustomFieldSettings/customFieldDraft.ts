import type {
  CustomFieldCreateInput,
  CustomFieldOptionInput,
  CustomFieldType,
  CustomFieldUpdateInput,
} from "@/__generated__/graphql";

import type { SensitiveFieldChoice } from "../PermissionSettings/sensitiveFieldChoice";

/** A field's "Show only when" rule: the controlling field and the values that show the field. */
export type ShownWhenDraft = { field: string; values: string[] };

/** One option as the drawers edit it: its id is null until the field is saved. */
export type CustomFieldOptionDraft = { id: string | null; label: string; active: boolean };

/** A custom field as its drawers edit it; position is null until the field is saved. */
export type CustomFieldDraft = {
  type: string;
  label: string;
  position: number | null;
  inList: boolean;
  active: boolean;
  sensitive: boolean;
  /** The sensitive choice of each profile the drawer lists, by its key. */
  profiles: Record<string, SensitiveFieldChoice>;
  options: CustomFieldOptionDraft[];
  /** Null shows the field always. */
  shownWhen: ShownWhenDraft | null;
};

/** A saved field the draft starts from. */
export type SavedCustomField = {
  id: string;
  type: string;
  label: string;
  position: number;
  inList: boolean;
  active: boolean;
  sensitive: boolean;
  options: readonly { id: string; label: string; active: boolean }[];
  shownWhen?: ShownWhenDraft | null;
};

/** One save the drawer runs, in order: the field, or one profile's new choice. */
export type DrawerSaveStep =
  { kind: "field" } | { kind: "profile"; key: string; choice: SensitiveFieldChoice };

/** The choice of a profile that does not name the field. */
export const NO_SENSITIVE_FIELD_CHOICE: SensitiveFieldChoice = { view: false, edit: false };

/** The draft of a new field. */
export const NEW_CUSTOM_FIELD_DRAFT: CustomFieldDraft = {
  type: "TEXT",
  label: "",
  position: null,
  inList: false,
  active: true,
  sensitive: false,
  profiles: {},
  options: [],
  shownWhen: null,
};

/** The draft of a saved field, with its options and the profiles' choices as they stand. */
export function customFieldDraftOf(
  saved: SavedCustomField,
  profiles: Record<string, SensitiveFieldChoice> = {},
): CustomFieldDraft {
  return {
    type: saved.type,
    label: saved.label,
    position: saved.position,
    inList: saved.inList,
    active: saved.active,
    sensitive: saved.sensitive,
    profiles: { ...profiles },
    options: saved.options.map(({ id, label, active }) => ({ id, label, active })),
    // Only the rule's own keys: the cache's __typename would make the update input invalid.
    shownWhen: saved.shownWhen
      ? { field: saved.shownWhen.field, values: [...saved.shownWhen.values] }
      : null,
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
    ...(draft.sensitive && { sensitive: true }),
    ...(draft.type === "CHOICE" && {
      options: draft.options.map(({ label }) => ({ label })),
    }),
    ...(draft.shownWhen && { shownWhen: draft.shownWhen }),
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
  if (draft.sensitive !== saved.sensitive) {
    changes.sensitive = draft.sensitive;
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
  if (!sameShownWhen(saved.shownWhen ?? null, draft.shownWhen)) {
    changes.shownWhen = draft.shownWhen;
    changed = true;
  }
  return changed ? changes : null;
}

/** Whether a new field can be saved: it needs a label with more than spaces. */
export function canSaveNew(draft: CustomFieldDraft): boolean {
  return draft.label.trim() !== "";
}

/** The changes a drawer would discard: the field and the profiles' choices, or 1 for a new field typed into. */
export function changeCount(
  saved: SavedCustomField | null,
  draft: CustomFieldDraft,
  savedProfiles: Record<string, SensitiveFieldChoice>,
): number {
  if (!saved) return sameDraft(draft, NEW_CUSTOM_FIELD_DRAFT) ? 0 : 1;
  return (
    Number(customFieldUpdateInput(saved, draft) !== null) +
    Number(!sameProfileChoices(draft.profiles, savedProfiles))
  );
}

/** Whether the drawer may save: a change to a saved field, or a new field with a label, and a rule only once it ticks a value. */
export function canSave(
  draft: CustomFieldDraft,
  drawer: { saved: boolean; changes: number },
): boolean {
  const ready = drawer.saved ? drawer.changes > 0 : canSaveNew(draft);
  return ready && draft.shownWhen?.values.length !== 0;
}

/** Whether two drafts hold the same values, so a drawer knows it has nothing to discard. */
export function sameDraft(left: CustomFieldDraft, right: CustomFieldDraft): boolean {
  return (
    left.type === right.type &&
    left.label === right.label &&
    left.position === right.position &&
    left.inList === right.inList &&
    left.active === right.active &&
    left.sensitive === right.sensitive &&
    sameProfileChoices(left.profiles, right.profiles) &&
    sameOptions(left.options, right.options) &&
    sameShownWhen(left.shownWhen, right.shownWhen)
  );
}

/** Whether two lists of profile choices tick the same field the same way. */
export function sameProfileChoices(
  left: Record<string, SensitiveFieldChoice>,
  right: Record<string, SensitiveFieldChoice>,
): boolean {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => {
      const choice = right[key];
      const held = left[key];
      return (
        choice !== undefined &&
        held !== undefined &&
        choice.view === held.view &&
        choice.edit === held.edit
      );
    })
  );
}

/**
 * The saves the drawer runs: the field when it changed or is new, and each profile whose choice
 * changed. A partial failure then leaves the field named by no more profiles than before, so the
 * order runs from sensitive to ordinary, profiles first, and every other change the field first.
 */
export function drawerSaveSteps(
  saved: { field: SavedCustomField; profiles: Record<string, SensitiveFieldChoice> } | null,
  draft: CustomFieldDraft,
): DrawerSaveStep[] {
  const fieldStep: DrawerSaveStep[] =
    saved === null || customFieldUpdateInput(saved.field, draft) !== null
      ? [{ kind: "field" }]
      : [];
  const profileSteps = profileStepsOf(saved, draft);
  const losesSensitive = saved !== null && saved.field.sensitive && !draft.sensitive;
  return losesSensitive ? [...profileSteps, ...fieldStep] : [...fieldStep, ...profileSteps];
}

/**
 * The steps that put the profiles back as the drawer opened them, after a save was refused past
 * their steps: each one saved, last first, with the choice it held then.
 */
export function restoreSteps(
  done: readonly DrawerSaveStep[],
  saved: Record<string, SensitiveFieldChoice>,
): DrawerSaveStep[] {
  return done
    .flatMap((step) =>
      step.kind === "profile"
        ? [
            {
              kind: "profile" as const,
              key: step.key,
              choice: saved[step.key] ?? NO_SENSITIVE_FIELD_CHOICE,
            },
          ]
        : [],
    )
    .reverse();
}

/** The profiles whose choice changed, in the order the drawer lists them. */
function profileStepsOf(
  saved: { field: SavedCustomField; profiles: Record<string, SensitiveFieldChoice> } | null,
  draft: CustomFieldDraft,
): DrawerSaveStep[] {
  const before = saved?.profiles ?? {};
  const keys = [
    ...Object.keys(draft.profiles),
    ...Object.keys(before).filter((key) => !(key in draft.profiles)),
  ];
  return keys.flatMap((key) => {
    const choice = draft.sensitive
      ? (draft.profiles[key] ?? NO_SENSITIVE_FIELD_CHOICE)
      : NO_SENSITIVE_FIELD_CHOICE;
    const held = before[key] ?? NO_SENSITIVE_FIELD_CHOICE;
    return choice.view === held.view && choice.edit === held.edit
      ? []
      : [{ kind: "profile" as const, key, choice }];
  });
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

/** Whether two rules name the same field and the same values, in any order. */
function sameShownWhen(left: ShownWhenDraft | null, right: ShownWhenDraft | null): boolean {
  if (left === null || right === null) return left === right;
  return (
    left.field === right.field &&
    left.values.length === right.values.length &&
    left.values.every((value) => right.values.includes(value))
  );
}
