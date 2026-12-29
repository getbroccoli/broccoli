import DataLoader from "dataloader";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { HistoryAuthor } from "@getbroccoli/sdk/records";

import { perRequest, type Resolvers } from "../../graphql";
import type { ReadEmployeesByUser, RecordHistoryReaderService } from "../app";
import { isUserAuthor } from "../domain";

/** Who made a change: a person's id, email and name, each read once per request. */
export function authorResolvers(
  reader: RecordHistoryReaderService,
  readEmployeesByUser: ReadEmployeesByUser,
): Pick<Resolvers, "RecordChangeAuthor"> {
  const authors = perRequest(
    () =>
      new DataLoader(async (userIds: readonly string[]) => {
        const [found, employees] = await Promise.all([
          reader.readAuthors(userIds),
          readEmployeesByUser(userIds),
        ]);
        return userIds.map((userId) => {
          const author = found.get(userId);
          return author && { ...author, name: employees.get(userId)?.name ?? author.name };
        });
      }),
  );
  const authorOf = (author: HistoryAuthor, context: GraphqlContext) =>
    isUserAuthor(author.kind) && author.id ? authors(context).load(author.id) : null;
  return {
    RecordChangeAuthor: {
      userId: (author) => (isUserAuthor(author.kind) ? author.id : null),
      email: async (author, _args, context) => (await authorOf(author, context))?.email ?? null,
      // The employee they sign in as names them first; setup makes the owner with an empty name.
      name: async (author, _args, context) =>
        (await authorOf(author, context))?.name.trim() || null,
    },
  };
}
