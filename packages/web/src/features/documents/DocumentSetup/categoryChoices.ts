import type {
  DocumentSetupStateFragment,
  SetUpDocumentCategoriesInput,
  DocumentSuggestionEdit,
} from "@/__generated__/graphql";

import type { CategoryDraft } from "../visibility";

/** The most characters a category's name takes, as the server checks it. */
const NAME_MAX_LENGTH = 100;

/** A category the wizard lists: a suggested one, or one the company added. */
export type CategoryChoice = CategoryDraft & {
  /** Keeps focus on the same row when its name changes. */
  rowId: number;
  /** The original defaults and permission key, absent for custom categories. */
  suggestion: DocumentSetupStateFragment["suggestions"][number] | null;
  chosen: boolean;
};

/** The suggestions as the wizard first lists them, none ticked. */
export function suggestedChoices(
  suggestions: DocumentSetupStateFragment["suggestions"],
): CategoryChoice[] {
  return suggestions.map((suggestion, rowId) => ({
    rowId,
    suggestion,
    name: suggestion.name,
    kind: suggestion.kind,
    sensitive: suggestion.sensitive,
    visibility: suggestion.visibility,
    confirmedLosingProfileKeys: [],
    chosen: false,
  }));
}

/** Keep the original suggestion so its grants still apply after edits. */
export function withOwnChoice(
  draft: CategoryDraft,
  choices: readonly CategoryChoice[],
  editing?: CategoryChoice,
): CategoryChoice[] {
  const remaining = choices.filter(
    (choice) => choice === editing || !isSameName(choice.name, draft.name),
  );
  const rowId = editing?.rowId ?? (remaining.at(-1)?.rowId ?? -1) + 1;
  const saved = { ...draft, rowId, suggestion: editing?.suggestion ?? null, chosen: true };
  return editing
    ? remaining.map((choice) => (choice === editing ? saved : choice))
    : [...remaining, saved];
}

/** Why a name cannot join the list, by the server's code; null when it can. */
export function ownNameRefusal(
  name: string,
  choices: readonly CategoryChoice[],
  editing?: CategoryChoice,
): string | null {
  if (name === "") return "required";
  if (name.length > NAME_MAX_LENGTH) return "too_long";
  const taken = choices.some(
    (choice) =>
      choice !== editing &&
      isSameName(choice.name, name) &&
      (choice.chosen || choice.suggestion !== null),
  );
  return taken ? "taken" : null;
}

function isSameName(one: string, other: string): boolean {
  return one.toLowerCase() === other.toLowerCase();
}

/** Send only changed defaults alongside the selected keys. */
export function setUpInputOf(choices: readonly CategoryChoice[]): SetUpDocumentCategoriesInput {
  const suggestionKeys: string[] = [];
  const suggestionEdits: DocumentSuggestionEdit[] = [];
  const ownCategories: SetUpDocumentCategoriesInput["ownCategories"] = [];
  for (const {
    chosen,
    suggestion,
    kind,
    name,
    sensitive,
    visibility,
    confirmedLosingProfileKeys,
  } of choices) {
    if (!chosen) continue;
    const draft = { name, sensitive, visibility, confirmedLosingProfileKeys };
    if (!suggestion) {
      ownCategories.push({ kind, ...draft });
      continue;
    }
    suggestionKeys.push(suggestion.key);
    if (
      name !== suggestion.name ||
      sensitive !== suggestion.sensitive ||
      visibility !== suggestion.visibility
    ) {
      suggestionEdits.push({ key: suggestion.key, ...draft });
    }
  }
  return { suggestionKeys, suggestionEdits, ownCategories };
}
