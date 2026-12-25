import type { AgentOperation, OperationCatalogue } from "./catalogue";

/** The most operations one search answers with. */
const MAX_MATCHES = 15;
/** A word in an operation's name says what it does; one in its description may only mention it. */
const NAME_WEIGHT = 3;
/** The query that lists the records of any type. */
const LIST_RECORDS = "records";
/** What every read does, though a query's name never says it. */
const READ_VERB = "list";

/** Words people use for one thing, by the word operation names use most. */
const SAME_WORDS = [
  ["update", "change", "edit", "set", "save", "modify", "rename"],
  ["create", "add", "new", "make", "start"],
  ["delete", "remove"],
  ["approve", "decide", "accept"],
  ["reject", "decline", "refuse"],
  ["hand", "assign", "give"],
  ["list", "show", "find", "read", "get", "see"],
  ["off", "leave", "absence", "holiday", "vacation"],
  ["employee", "people", "person", "staff"],
  ["allowance", "balance", "entitlement"],
  ["picture", "photo", "avatar"],
];

/** Words that say nothing about which operation is meant. */
const FILLER = new Set(
  "a an the of to for in on by with from and or is are i me my our who what how can s someone".split(
    " ",
  ),
);

/** The record types an agent can list, by the name it gives `records`. */
type ListedRecordTypes = Readonly<Record<string, { port?: { labelPlural: string } }>>;

/** Finds operations by the words in their names and descriptions, and record types by their label. */
export function createOperationSearch(
  catalogue: OperationCatalogue,
  recordTypes: ListedRecordTypes,
) {
  const entries = [
    ...recordReads(catalogue, recordTypes),
    ...[...catalogue.values()].map((operation) => entryOf(operation)),
  ];
  const weightOf = rarityOf(
    entries.map(({ nameWords, descriptionWords }) => new Set([...nameWords, ...descriptionWords])),
  );
  return (query: string): AgentOperation[] => {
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

/** The `records` operation once for each type it lists, as its own name and description say none of them. */
function recordReads(catalogue: OperationCatalogue, recordTypes: ListedRecordTypes) {
  const records = catalogue.get(LIST_RECORDS);
  if (!records) return [];
  return Object.entries(recordTypes).flatMap(([recordType, { port }]) =>
    port
      ? [
          entryOf(
            {
              ...records,
              description: `Reads ${port.labelPlural}, with recordType "${recordType}".`,
            },
            `${recordType} ${port.labelPlural}`,
          ),
        ]
      : [],
  );
}

function entryOf(operation: AgentOperation, name = operation.name) {
  const said = wordsOf(operation.description);
  return {
    operation,
    nameWords: new Set(wordsOf(name)),
    descriptionWords: new Set(operation.kind === "read" ? [...said, READ_VERB] : said),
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
    .map((word) => SAME_WORD.get(word) ?? SAME_WORD.get(stemOf(word)) ?? stemOf(word));
}

/** Drops a plural or tense ending, enough for "expenses" to match "expense". */
function stemOf(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  const stem = word.length > 5 ? word.replace(/(ing|ed)$/, "") : word;
  return stem.length > 3 ? stem.replace(/(?<!s)s$/, "").replace(/e$/, "") : stem;
}

const SAME_WORD = new Map(
  SAME_WORDS.flatMap(([first, ...others]) =>
    [first!, ...others].flatMap((word) => [
      [word, first!] as const,
      [stemOf(word), first!] as const,
    ]),
  ),
);
