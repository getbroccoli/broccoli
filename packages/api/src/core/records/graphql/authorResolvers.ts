import DataLoader from "dataloader";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { HistoryAuthor } from "@getbroccoli/sdk/records";

import { perRequest, type Resolvers } from "../../graphql";
import type { Author, RecordHistoryReaderService } from "../app";

/** Who made a change: a person's id, email and own name, each read once per request. */
export function authorResolvers(
  reader: RecordHistoryReaderService,
): Pick<Resolvers, "RecordChangeAuthor"> {
  const authors = perRequest(
    () =>
      new DataLoader<string, Author | null>(async (userIds) => {
        const found = await reader.readAuthors(userIds);
        return userIds.map((userId) => found.get(userId) ?? null);
      }),
  );
  const authorOf = (author: HistoryAuthor, context: GraphqlContext) =>
    isUser(author.kind) && author.id ? authors(context).load(author.id) : null;
  return {
    RecordChangeAuthor: {
      userId: (author) => (isUser(author.kind) ? author.id : null),
      email: async (author, _args, context) => (await authorOf(author, context))?.email ?? null,
      name: async (author, _args, context) => (await authorOf(author, context))?.name ?? null,
    },
  };
}

/** A person made the change, in the browser or through their connected agent. */
function isUser(kind: string): boolean {
  return kind === "SIGNED_IN_USER" || kind === "CONNECTED_AGENT";
}
