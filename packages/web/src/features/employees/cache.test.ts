import { type ApolloCache, ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { of } from "rxjs";
import { expect, it } from "vitest";

import { forgetEmployee } from "./cache";
import { personCacheParts } from "./EmployeePanel/moduleParts";

const TASKS = gql(`query Tasks { myTasks { needsYou { id subject { id firstName } } } }`);
const BADGES = gql(`query Badges { badges { id employeeId } }`);
const PANEL = gql(`query Panel { employee(id: "amira") { id firstName } }`);

it("reads tasks and a module's rows about a removed person again, and shows nobody in their panel", async () => {
  const client = await clientWithAmira();
  personCacheParts.add("example", forgetBadges);

  await forgetEmployee(client, "amira");

  expect(client.readQuery({ query: TASKS })).toBeNull();
  expect(client.readQuery({ query: BADGES })).toBeNull();
  expect(client.readQuery({ query: PANEL })).toEqual({ employee: null });
});

/** How a module with rows about people drops them. */
function forgetBadges(cache: ApolloCache): void {
  // eslint-disable-next-line no-restricted-properties -- stands in for a module's own cache.ts.
  cache.evict({ fieldName: "badges" });
}

/** A client whose hidden lists hold Amira's task and badge. */
async function clientWithAmira(): Promise<ApolloClient> {
  const amira = { __typename: "Employee", id: "amira", firstName: "Amira" };
  const data = {
    employee: amira,
    myTasks: {
      __typename: "MyTasks",
      needsYou: [{ __typename: "Task", id: "task-1", subject: amira }],
    },
    badges: [{ __typename: "Badge", id: "badge-1", employeeId: "amira" }],
  };
  const client = new ApolloClient({
    link: new ApolloLink(() => of({ data })),
    cache: new InMemoryCache({ possibleTypes: { AnyRecord: ["Employee", "Task"] } }),
  });
  for (const query of [TASKS, BADGES, PANEL]) await client.query({ query });
  return client;
}
