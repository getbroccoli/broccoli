import {
  buildSchema,
  type GraphQLInputType,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isRequiredArgument,
  isRequiredInputField,
} from "graphql";
import { z } from "zod";

import { createSchema } from "../../src/core/graphql";
import {
  createOperationCatalogue,
  type GraphqlOperation,
  operationDocument,
  soleInputOf,
} from "../../src/modules/mcpAgents/mcp";

/** Builds the document an agent's call without `fields` runs, for every operation of a schema. */
export function defaultOperationDocuments(typeDefs: string[]) {
  const schema = createSchema(typeDefs.map((sdl, index) => ({ name: `${index}`, typeDefs: sdl })));
  const operations = [...createOperationCatalogue(schema, {}).values()];
  return {
    schema,
    documents: new Map(
      operations.flatMap((operation) => {
        if (operation.source !== "graphql") return [];
        const { args } = operation.field;
        const input = soleInputOf(args);
        const values = input
          ? requiredValues(Object.values(input.getFields()).filter(isRequiredInputField))
          : requiredValues(args.filter(isRequiredArgument));
        return [[operation.name, () => operationDocument(schema, operation, values)] as const];
      }),
    ),
  };
}

function requiredValues(fields: readonly { name: string; type: GraphQLInputType }[]) {
  return Object.fromEntries(fields.map(({ name, type }) => [name, sampleOf(type)]));
}

function sampleOf(type: GraphQLInputType): unknown {
  if (isNonNullType(type)) return sampleOf(type.ofType);
  if (isListType(type)) return [];
  if (isEnumType(type)) return type.getValues()[0]!.name;
  if (isInputObjectType(type)) {
    const fields = Object.values(type.getFields());
    return requiredValues(type.isOneOf ? fields.slice(0, 1) : fields.filter(isRequiredInputField));
  }
  return SAMPLES[type.name] ?? "text";
}

const SAMPLES: Record<string, unknown> = {
  Int: 1,
  Float: 1,
  Boolean: true,
  Date: "2026-01-01",
  DateTime: "2026-01-01T00:00:00Z",
};

/** A small app that lends books, with each shape an operation can have. */
const librarySchema = buildSchema(`
  directive @directMutation on FIELD_DEFINITION
  scalar Date

  type Query {
    "The books on the shelves."
    books(status: BookStatus, first: Int): BookPage!
    book(id: ID!): Book
    today: Date!
    "One page of a type's records."
    records(recordType: ID!): [ID!]!
  }
  type Mutation {
    books: BookMutations!
    records: RecordMutations!
    "Closes the library."
    close: Boolean! @directMutation
  }
  type RecordMutations {
    "Creates a record of any type."
    create(recordType: ID!, valuesJson: String!): ID!
  }
  type BookMutations {
    "Lends one book to a member."
    lend(input: LendInput!): LendPayload!
    lendMany(ids: [ID!]!, holder: ID!): LendManyPayload!
  }

  enum BookStatus { ON_SHELF LENT }
  type BookPage { edges: [BookEdge!]! hasMore: Boolean! }
  type BookEdge { node: Book! cursor: String! }
  type Book {
    id: ID!
    title: String!
    author: Author!
    history(year: Int!): [String!]!
    reviews(first: Int): ReviewPage!
    "The books that continue its story."
    sequels(until: Date!, first: Int): [Book!]!
  }
  type Author { id: ID! name: String! books: [Book!]! }
  type ReviewPage { edges: [ReviewEdge!]! }
  type ReviewEdge { node: Review! }
  type Review { id: ID! text: String! }

  input LendInput { id: ID!, due: Date, terms: [TermInput!] }
  input TermInput { note: String!, status: BookStatus = LENT, sub: TermInput }
  type LendPayload { book: Book error: LendError }
  type LendManyPayload { saved: [Book!]! refusedIds: [ID!]! skipped: [SkippedBook!]! error: LendError }
  type SkippedBook { book: Book! reason: String! }
  union LendError = LentError | FieldsError
  type LentError { message: String! until: Date! }
  type FieldsError { message: String! until: Int! }
`);

const libraryCatalogue = createOperationCatalogue(librarySchema, {
  "shelves.move": { params: z.object({ shelf: z.string() }) },
});

/** That app as an agent finds it. */
export const library = {
  schema: librarySchema,
  catalogue: libraryCatalogue,
  recordTypes: {
    "library.Shelf": {
      port: { label: "Shelf", labelPlural: "Shelves" },
      create: { fields: ["floor", "label"] },
    },
    "library.Lock": {},
  },
  operation(name: string): GraphqlOperation {
    const operation = libraryCatalogue.get(name);
    if (operation?.source !== "graphql") throw new Error(`The library has no operation ${name}`);
    return operation;
  },
};
