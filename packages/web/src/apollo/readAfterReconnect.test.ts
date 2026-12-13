import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { delay, of } from "rxjs";
import { expect, it, vi } from "vitest";

import { readAfterReconnect } from "./readAfterReconnect";

const COMPANY = gql`
  query Company {
    company {
      id
      name
      logoUrl
    }
  }
`;
const LOCATIONS = gql`
  query Locations {
    locations {
      id
      name
    }
  }
`;
const PROFILE = gql`
  fragment Reconnect_profile on Employee {
    id
    firstName
    lastName
  }
`;
const SESSION = gql`
  query Session {
    me {
      id
      email
      employee {
        id
        ...Reconnect_profile
      }
    }
  }
  ${PROFILE}
`;

it("keeps the company on screen and the person's name readable while a reconnect reads again", async () => {
  const { api, client } = clientAnswering();
  const shown: (string | undefined)[] = [];
  const company = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    shown.push((data as { company?: { name: string } } | undefined)?.company?.name);
  });
  const { data } = await client.query({ query: SESSION });
  const profileShown: boolean[] = [];
  const profile = client
    .watchFragment({
      fragment: PROFILE,
      from: (data as { me: { employee: { __typename: "Employee"; id: string } } }).me.employee,
    })
    .subscribe(({ complete }) => {
      profileShown.push(complete);
    });
  await vi.waitFor(() => expect(shown).toContain("Broccoli"));
  await vi.waitFor(() => expect(profileShown).toContain(true));

  api.company = "Acme Corp";
  await readAfterReconnect(client);

  await vi.waitFor(() => expect(shown.at(-1)).toBe("Acme Corp"));
  // Nothing between the old name and the new one: only the first read showed none while loading.
  expect(shown).toEqual([undefined, "Broccoli", "Acme Corp"]);
  // The profile menu keeps the person's name readable rather than falling back to a placeholder.
  expect(profileShown.every(Boolean)).toBe(true);
  // The session, which no component on screen reads, reads from the API when it reads next.
  expect(client.readQuery({ query: SESSION })).toBeNull();
  expect(api.sent.filter((name) => name === "Company")).toHaveLength(2);
  company.unsubscribe();
  profile.unsubscribe();
});

it("reads a screen nobody shows from the API when it shows next", async () => {
  const { api, client } = clientAnswering();
  await client.query({ query: LOCATIONS });

  await readAfterReconnect(client);

  // Shown next, it finds no answer cached and reads from the API, not from what the stream missed.
  expect(client.readQuery({ query: LOCATIONS })).toBeNull();
  expect(api.sent).toEqual(["Locations"]);
  await client.query({ query: LOCATIONS });
  expect(api.sent).toEqual(["Locations", "Locations"]);
});

/** A client whose API answers with the company and people as they are now, and counts what it sends. */
function clientAnswering() {
  const api = { company: "Broccoli", sent: [] as string[] };
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    const company = { __typename: "Company", id: "company", name: api.company, logoUrl: null };
    const amira = { __typename: "Employee", id: "amira", firstName: "Amira", lastName: "Haddad" };
    const me = {
      __typename: "User",
      id: "user",
      email: "amira@example.com",
      employee: amira,
    };
    const locations = [{ __typename: "Location", id: "london", name: "London" }];
    // Later, as a real API answers.
    return of({ data: { company, me, locations } }).pipe(delay(0));
  });
  return {
    api,
    client: new ApolloClient({ link, cache: new InMemoryCache(), dataMasking: true }),
  };
}
