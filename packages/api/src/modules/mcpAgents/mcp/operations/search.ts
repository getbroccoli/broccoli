import {
  type GraphQLField,
  type GraphQLNamedType,
  type GraphQLObjectType,
  type GraphQLType,
  getNamedType,
  getNullableType,
  isLeafType,
  isListType,
  isObjectType,
  isRequiredArgument,
  print,
} from "graphql";
import { publicRecordType, type RecordType } from "@getbroccoli/sdk/records";

import type { AgentOperation, OperationCatalogue } from "./catalogue";
import { isPageType, plainFieldsOf, selectionSetOf, withoutPages } from "./plainFields";

/** The most operations one search answers with. */
const MAX_MATCHES = 15;
/** A word in an operation's name says what it does; one in its description may only mention it. */
const NAME_WEIGHT = 3;
/** The query that lists the records of any type, and the mutation that creates one. */
const LIST_RECORDS = "records";
const CREATE_RECORD = "records.create";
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
  ["off", "out", "leave", "absence", "away", "holiday", "vacation"],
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

/** The record types an agent can list or create, by the name it gives `records`. */
type ListedRecordTypes = Readonly<
  Record<string, { port?: { labelPlural: string }; create?: { fields: readonly string[] } }>
>;

/** Finds operations by the words in their names and descriptions, the shortest name first among equals, record types by their label, and what a page's records hold. */
export function createOperationSearch(
  catalogue: OperationCatalogue,
  recordTypes: ListedRecordTypes,
) {
  const entries: SearchEntry[] = [
    ...recordReads(catalogue, recordTypes),
    ...recordCreates(catalogue, recordTypes),
    ...recordFieldReads(catalogue),
    ...[...catalogue.values()].map((operation) => entryOf(operation)),
  ];
  const weightOf = rarityOf(
    entries.map(({ nameWords, descriptionWords }) => new Set([...nameWords, ...descriptionWords])),
  );
  /** `creatable` are the record types the caller may create; the others' creates are left out. */
  return (query: string, creatable: ReadonlySet<string> = new Set()): AgentOperation[] => {
    const words = [...new Set(wordsOf(query))];
    return entries
      .filter(({ creates }) => creates === undefined || creatable.has(creates))
      .map(({ operation, nameWords, descriptionWords }) => ({
        operation,
        nameLength: nameWords.size,
        score: words.reduce((score, word) => {
          const weight = nameWords.has(word) ? NAME_WEIGHT : descriptionWords.has(word) ? 1 : 0;
          return score + weight * weightOf(word);
        }, 0),
      }))
      .filter(({ score }) => score > 0)
      .sort((one, other) => other.score - one.score || one.nameLength - other.nameLength)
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
              description: `Reads ${port.labelPlural}, with recordType "${publicRecordType(recordType as RecordType)}".`,
            },
            `${recordType} ${port.labelPlural}`,
          ),
        ]
      : [],
  );
}

/** The `records.create` operation once for each type that people create. */
function recordCreates(catalogue: OperationCatalogue, recordTypes: ListedRecordTypes) {
  const creation = catalogue.get(CREATE_RECORD);
  if (!creation) return [];
  return Object.entries(recordTypes).flatMap(([recordType, { port, create }]) => {
    if (!port || !create) return [];
    const description = `Creates a record of ${port.labelPlural}, with recordType "${publicRecordType(recordType as RecordType)}" and valuesJson holding any of ${create.fields.join(", ")}.`;
    const name = `create ${recordType} ${port.labelPlural}`;
    return [{ ...entryOf({ ...creation, description }, name), creates: recordType }];
  });
}

/** Each query that lists records, once for every list they hold and every field that needs values, such as who's out. */
function recordFieldReads(catalogue: OperationCatalogue) {
  return [...catalogue.values()].flatMap((operation) => {
    const record = operation.source === "graphql" ? pagedRecordOf(operation.field.type) : undefined;
    if (!record) return [];
    return Object.values(record.getFields())
      .filter(isFoundByItself)
      .map((field) =>
        entryOf(
          {
            ...operation,
            description: `Reads ${field.name} of each ${record.name}, with fields: edges { node { id ${callOf(field)} } } pageInfo { hasNextPage endCursor }. ${field.description} The list: ${operation.description}`,
          },
          field.name,
          `${record.name}. ${field.description}`,
        ),
      );
  });
}

/** The type of the records in a page of results, `edges { node }`. */
function pagedRecordOf(type: GraphQLType): GraphQLObjectType | undefined {
  const node = fieldTypeOf(fieldTypeOf(getNamedType(type), "edges"), "node");
  return isObjectType(node) ? node : undefined;
}

function fieldTypeOf(type: GraphQLNamedType | undefined, name: string) {
  const field = isObjectType(type) ? type.getFields()[name] : undefined;
  return field && getNamedType(field.type);
}

/** Whether a described field needs values or is a list. Not a page: each record listed would read its own. */
function isFoundByItself({ description, type, args }: GraphQLField<unknown, unknown>): boolean {
  const fieldType = getNamedType(type);
  if (!description || isLeafType(fieldType) || isPageType(fieldType)) return false;
  return isListType(getNullableType(type)) || args.some(isRequiredArgument);
}

/** Such as `whosOut(from: Date!, until: Date!) { days { date } }`. */
function callOf(field: GraphQLField<unknown, unknown>): string {
  const values = field.args
    .filter(isRequiredArgument)
    .map((arg) => `${arg.name}: ${String(arg.type)}`)
    .join(", ");
  const selections = withoutPages(field, plainFieldsOf(getNamedType(field.type), 2));
  return `${field.name}${values && `(${values})`} ${print(selectionSetOf(selections))}`.replaceAll(
    /\s+/g,
    " ",
  );
}

interface SearchEntry {
  operation: AgentOperation;
  nameWords: ReadonlySet<string>;
  descriptionWords: ReadonlySet<string>;
  /** The record type a `records.create` entry creates. */
  creates?: string;
}

function entryOf(
  operation: AgentOperation,
  name = operation.name,
  description = operation.description,
): SearchEntry {
  const said = wordsOf(description);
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
