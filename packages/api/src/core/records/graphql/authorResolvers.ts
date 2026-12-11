import DataLoader from "dataloader";
import type { GraphqlContext } from "@getbroccoli/sdk/graphql";
import type { HistoryAuthor } from "@getbroccoli/sdk/records";

import { perRequest, type Resolvers } from "../../graphql";
import type { RecordHistoryReaderService } from "../app";

/** Employees' full names by the user who signs in as them, as history names a change's author. */
export type ReadEmployeeNamesByUser = (userIds: readonly string[]) => Promise<Map<string, string>>;

/** Who made a change: a person's id, email and name, each read once per request. */
export function authorResolvers(
  reader: RecordHistoryReaderService,
  readEmployeeNamesByUser: ReadEmployeeNamesByUser,
): Pick<Resolvers, "RecordChangeAuthor"> {
  const authors = perRequest(
    () =>
      new DataLoader(async (userIds: readonly string[]) => {
        const [found, employeeNames] = await Promise.all([
          reader.readAuthors(userIds),
          readEmployeeNamesByUser(userIds),
        ]);
        return userIds.map((userId) => {
          const author = found.get(userId);
          return author && { ...author, name: employeeNames.get(userId) ?? author.name };
        });
      }),
  );
  const authorOf = (author: HistoryAuthor, context: GraphqlContext) =>
    isUser(author.kind) && author.id ? authors(context).load(author.id) : null;
  return {
    RecordChangeAuthor: {
      userId: (author) => (isUser(author.kind) ? author.id : null),
      email: async (author, _args, context) => (await authorOf(author, context))?.email ?? null,
      // The employee they sign in as names them first; setup makes the owner with an empty name.
      name: async (author, _args, context) =>
        (await authorOf(author, context))?.name.trim() || null,
    },
  };
}

/** A person made the change, in the browser or through their connected agent. */
function isUser(kind: string): boolean {
  return kind === "SIGNED_IN_USER" || kind === "CONNECTED_AGENT";
}
