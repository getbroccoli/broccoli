import type { AgentOperation, OperationCatalogue } from "./catalogue";

/** The most operations one search answers with. */
const MAX_MATCHES = 8;
/** A word in an operation's name says what it does; one in its description may only mention it. */
const NAME_WEIGHT = 3;

/** Verbs people use for one kind of change, by the word operation names use most. */
const SAME_VERBS = [
  ["update", "change", "edit", "set", "save", "modify", "rename"],
  ["create", "add", "new", "make", "start"],
  ["delete", "remove"],
  ["approve", "decide", "accept"],
  ["reject", "decline", "refuse"],
  ["list", "show", "find", "read", "get", "see"],
  ["off", "leave", "absence", "holiday", "vacation"],
];

/** Words that say nothing about which operation is meant. */
const FILLER = new Set(
  "a an the of to for in on by with from and or is are i me who what how can s someone".split(" "),
);

/** Finds operations by the words in their names and descriptions; an exact name finds that one alone. */
export function createOperationSearch(catalogue: OperationCatalogue) {
  const entries = [...catalogue.values()].map((operation) => ({
    operation,
    nameWords: new Set(wordsOf(operation.name)),
    descriptionWords: new Set(wordsOf(operation.description)),
  }));
  const weightOf = rarityOf(
    entries.map(({ nameWords, descriptionWords }) => new Set([...nameWords, ...descriptionWords])),
  );
  return (query: string): AgentOperation[] => {
    const exact = catalogue.get(query.trim());
    if (exact) return [exact];
    const words = [...new Set(wordsOf(query))];
    return entries
      .map(({ operation, nameWords, descriptionWords }) => ({
        operation,
        score: words.reduce((score, word) => {
          const weight = nameWords.has(word) ? NAME_WEIGHT : descriptionWords.has(word) ? 1 : 0;
          return score + weight * weightOf(word);
        }, 0),
      }))
      .filter(({ score }) => score > 0)
      .sort((one, other) => other.score - one.score)
      .slice(0, MAX_MATCHES)
      .map(({ operation }) => operation);
  };
}

/** A word few operations have tells them apart better than one most have. */
function rarityOf(documents: ReadonlySet<string>[]) {
  const counts = new Map<string, number>();
  for (const word of documents.flatMap((words) => [...words])) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return (word: string) => Math.log(1 + documents.length / (counts.get(word) ?? 1));
}

function wordsOf(text: string): string[] {
  return text
    .replaceAll(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter((word) => word !== "" && !FILLER.has(word))
    .map((word) => VERB_BY_WORD.get(word) ?? VERB_BY_WORD.get(stemOf(word)) ?? stemOf(word));
}

/** Drops a plural or tense ending, enough for "expenses" to match "expense". */
function stemOf(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  const stem = word.length > 5 ? word.replace(/(ing|ed)$/, "") : word;
  return stem.length > 3 ? stem.replace(/(?<!s)s$/, "").replace(/e$/, "") : stem;
}

const VERB_BY_WORD = new Map(
  SAME_VERBS.flatMap(([first, ...others]) =>
    [first!, ...others].flatMap((word) => [
      [word, first!] as const,
      [stemOf(word), first!] as const,
    ]),
  ),
);
