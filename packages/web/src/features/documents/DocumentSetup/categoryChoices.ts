import type {
  DocumentSetupStateFragment,
  SetUpDocumentCategoriesInput,
} from "@/__generated__/graphql";

import type { CategoryDraft } from "../visibility";

/** The most characters a category's name takes, as the server checks it. */
const NAME_MAX_LENGTH = 100;

/** A category the wizard lists: a suggested one, or one the company added. */
export type CategoryChoice = CategoryDraft & {
  /** Keeps focus on the same row when its name or suggestion key changes. */
  rowId: number;
  /** A suggestion's key; null for the company's own. */
  suggestionKey: string | null;
  chosen: boolean;
};

/** The suggestions as the wizard first lists them, none ticked. */
export function suggestedChoices(
  suggestions: DocumentSetupStateFragment["suggestions"],
): CategoryChoice[] {
  return suggestions.map(({ key, name, kind, sensitive, visibility }, rowId) => ({
    rowId,
    suggestionKey: key,
    name,
    kind,
    sensitive,
    visibility,
    confirmedLosingProfileKeys: [],
    chosen: false,
  }));
}

/** An edited suggestion becomes a custom category so setup saves its access instead of the preset. */
export function withOwnChoice(
  draft: CategoryDraft,
  choices: readonly CategoryChoice[],
  editing?: CategoryChoice,
): CategoryChoice[] {
  const remaining = choices.filter(
    (choice) => choice === editing || !isSameName(choice.name, draft.name),
  );
  const rowId = editing?.rowId ?? (remaining.at(-1)?.rowId ?? -1) + 1;
  const saved = { ...draft, rowId, suggestionKey: null, chosen: true };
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
      (choice.chosen || choice.suggestionKey !== null),
  );
  return taken ? "taken" : null;
}

function isSameName(one: string, other: string): boolean {
  return one.toLowerCase() === other.toLowerCase();
}

/** What the wizard sends: the ticked suggestions by key, and the ticked categories of the company's own. */
export function setUpInputOf(choices: readonly CategoryChoice[]): SetUpDocumentCategoriesInput {
  const chosen = choices.filter((choice) => choice.chosen);
  return {
    suggestionKeys: chosen.flatMap(({ suggestionKey }) => suggestionKey ?? []),
    ownCategories: chosen
      .filter(({ suggestionKey }) => suggestionKey === null)
      .map(({ name, kind, sensitive, visibility, confirmedLosingProfileKeys }) => ({
        name,
        kind,
        sensitive,
        visibility,
        confirmedLosingProfileKeys,
      })),
  };
}
