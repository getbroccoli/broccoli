import type {
  DocumentSetupStateFragment,
  SetUpDocumentCategoriesInput,
} from "@/__generated__/graphql";

import type { CategoryDraft } from "../visibility";

/** The most characters a category's name takes, as the server checks it. */
const NAME_MAX_LENGTH = 100;

/** A category the wizard lists: a suggested one, or one the company added. */
export type CategoryChoice = CategoryDraft & {
  /** A suggestion's key; null for the company's own. */
  suggestionKey: string | null;
  chosen: boolean;
};

/** The suggestions as the wizard first lists them, none ticked. */
export function suggestedChoices(
  suggestions: DocumentSetupStateFragment["suggestions"],
): CategoryChoice[] {
  return suggestions.map(({ key, name, kind, sensitive, visibility }) => ({
    suggestionKey: key,
    name,
    kind,
    sensitive,
    visibility,
    confirmedLosingProfileKeys: [],
    chosen: false,
  }));
}

/** The list with an own category at its end, in place of an unticked own one with its name. */
export function withOwnChoice(
  draft: CategoryDraft,
  choices: readonly CategoryChoice[],
): CategoryChoice[] {
  return [
    ...choices.filter(({ name }) => !isSameName(name, draft.name)),
    { ...draft, suggestionKey: null, chosen: true },
  ];
}

/** Why a name cannot join the list, by the server's code; null when it can. */
export function ownNameRefusal(name: string, choices: readonly CategoryChoice[]): string | null {
  if (name === "") return "required";
  if (name.length > NAME_MAX_LENGTH) return "too_long";
  const taken = choices.some(
    (choice) => isSameName(choice.name, name) && (choice.chosen || choice.suggestionKey !== null),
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
