import { ApolloClient, ApolloLink, gql, InMemoryCache } from "@apollo/client";
import { delay, of, throwError } from "rxjs";
import { expect, it, vi } from "vitest";

import { recordListsRevision } from "./liveRecords";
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
const COMPANY_CURRENCY = gql`
  query CompanyCurrency {
    company {
      id
      currency
    }
  }
`;
const COMPANY_LOGO = gql`
  query CompanyLogo {
    company {
      id
      name
      logoUrl
    }
  }
`;
const COMPANY_BY_TEAM = gql`
  query CompanyByTeam($filter: CompanyFilter) {
    company(filter: $filter) {
      id
      name
    }
  }
`;
const COMPANY_BY_TEAM_LOGO = gql`
  query CompanyByTeamLogo($filter: CompanyFilter) {
    company(filter: $filter) {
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
const EMPLOYEES = gql`
  query Employees {
    employees(first: 100) {
      edges {
        node {
          id
          firstName
        }
      }
    }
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

it("keeps the company on screen while it reads it again after a reconnect", async () => {
  const { api, client } = clientAnswering();
  const shown: (string | undefined)[] = [];
  const company = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    shown.push((data as { company?: { name: string } } | undefined)?.company?.name);
  });
  await vi.waitFor(() => expect(shown).toContain("Broccoli"));
  api.company = "Acme Corp";

  await readAfterReconnect(client);

  await vi.waitFor(() => expect(shown.at(-1)).toBe("Acme Corp"));
  // Nothing between the old name and the new one: only the first read showed none while loading.
  expect(shown).toEqual([undefined, "Broccoli", "Acme Corp"]);
  expect(api.sent.filter((name) => name === "Company")).toHaveLength(2);
  company.unsubscribe();
});

it("tells record lists to read again what the cache does not hold", async () => {
  const before = recordListsRevision();

  await readAfterReconnect(clientAnswering().client);

  expect(recordListsRevision()).toBeGreaterThan(before);
});

it("keeps the brand usable after reconnect while opening currency reads the newer server value", async () => {
  const { api, client } = clientAnswering();
  client.writeQuery({
    query: COMPANY_CURRENCY,
    data: { company: { __typename: "Company", id: "company", currency: "GBP" } },
  });
  client.writeQuery({
    query: COMPANY,
    data: {
      company: { __typename: "Company", id: "company", name: "Broccoli", logoUrl: null },
    },
  });
  const shown: (string | undefined)[] = [];
  const brand = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    shown.push((data as { company?: { name: string } } | undefined)?.company?.name);
  });
  await vi.waitFor(() => expect(shown).toEqual(["Broccoli"]));
  api.currency = "EUR";

  await readAfterReconnect(client);

  expect(shown).toEqual(["Broccoli"]);
  expect(client.readQuery({ query: COMPANY })).toMatchObject({
    company: { id: "company", name: "Broccoli", logoUrl: null },
  });
  const { data } = await client.query({ query: COMPANY_CURRENCY });
  expect(data).toMatchObject({ company: { id: "company", currency: "EUR" } });
  expect(shown).toEqual(["Broccoli"]);
  brand.unsubscribe();
});

it("keeps the person's name readable while a reconnect reads the page again", async () => {
  const { client } = clientAnswering();
  const { data } = await client.query({ query: SESSION });
  const session = client.watchQuery({ query: SESSION }).subscribe(() => undefined);
  const complete: boolean[] = [];
  const profile = client
    .watchFragment({
      fragment: PROFILE,
      from: (data as { me: { employee: { __typename: "Employee"; id: string } } }).me.employee,
    })
    .subscribe(({ complete: isComplete }) => {
      complete.push(isComplete);
    });

  await readAfterReconnect(client);

  // Never incomplete, which the profile menu would show as a placeholder instead of the name.
  expect(complete).toContain(true);
  expect(complete).not.toContain(false);
  profile.unsubscribe();
  session.unsubscribe();
});

it("keeps an answer whose field a type policy names without its arguments", async () => {
  const { client } = clientAnswering({
    Query: { fields: { employees: { keyArgs: false } } },
  });
  const shown: (string | undefined)[] = [];
  const employees = client.watchQuery({ query: EMPLOYEES }).subscribe(({ data }) => {
    const people = (
      data as { employees?: { edges: { node: { firstName: string } }[] } } | undefined
    )?.employees;
    shown.push(people?.edges[0]?.node.firstName);
  });
  await vi.waitFor(() => expect(shown).toContain("Amira"));

  const reconnecting = readAfterReconnect(client);
  // The policy names the answer `employees`, so the reconnect must keep it while it reads it again.
  expect(client.readQuery({ query: EMPLOYEES })).not.toBeNull();

  await reconnecting;
  employees.unsubscribe();
});

it("keeps an answer another screen read while one read of it fails", async () => {
  const { api, client } = clientAnswering();
  const company = client.watchQuery({ query: COMPANY }).subscribe(() => undefined);
  const logo = client.watchQuery({ query: COMPANY_LOGO }).subscribe(() => undefined);
  await vi.waitFor(() => expect(client.readQuery({ query: COMPANY })).not.toBeNull());
  api.failedRead = "CompanyLogo";

  await expect(readAfterReconnect(client)).rejects.toThrow();

  expect(client.readQuery({ query: COMPANY })).not.toBeNull();
  company.unsubscribe();
  logo.unsubscribe();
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

it("drops what a screen showed when its read fails after a reconnect", async () => {
  const { api, client } = clientAnswering();
  const locations = client.watchQuery({ query: LOCATIONS }).subscribe(() => undefined);
  await vi.waitFor(() => expect(client.readQuery({ query: LOCATIONS })).not.toBeNull());
  api.refused = true;

  await expect(readAfterReconnect(client)).rejects.toThrow();

  expect(client.readQuery({ query: LOCATIONS })).toBeNull();
  locations.unsubscribe();
});

it("shares one reconnect read between observers with equal nested variables in another key order", async () => {
  const { api, client } = clientAnswering();
  const firstShown: (string | undefined)[] = [];
  const secondShown: (string | undefined)[] = [];
  const first = client
    .watchQuery({
      query: COMPANY_BY_TEAM,
      variables: { filter: { teams: ["eng", "ops"], active: true } },
    })
    .subscribe(({ data }) => firstShown.push(companyName(data)));
  const second = client
    .watchQuery({
      query: COMPANY_BY_TEAM,
      variables: { filter: { active: true, teams: ["eng", "ops"] } },
    })
    .subscribe(({ data }) => secondShown.push(companyName(data)));
  await vi.waitFor(() => expect(secondShown).toContain("Broccoli"));
  api.sent.length = 0;
  api.company = "Acme Corp";

  await readAfterReconnect(client);

  await vi.waitFor(() =>
    expect([firstShown.at(-1), secondShown.at(-1)]).toEqual(["Acme Corp", "Acme Corp"]),
  );
  expect(api.sent).toEqual(["CompanyByTeam"]);
  first.unsubscribe();
  second.unsubscribe();
});

it("reads distinct filters and selections again after a reconnect", async () => {
  const { api, client } = clientAnswering();
  const loaded = [false, false, false];
  const watchers = [
    client
      .watchQuery({
        query: COMPANY_BY_TEAM,
        variables: { filter: { teams: ["eng", "ops"], active: true } },
      })
      .subscribe(({ data }) => {
        loaded[0] ||= companyName(data) !== undefined;
      }),
    client
      .watchQuery({
        query: COMPANY_BY_TEAM,
        variables: { filter: { active: true, teams: ["ops", "eng"] } },
      })
      .subscribe(({ data }) => {
        loaded[1] ||= companyName(data) !== undefined;
      }),
    client
      .watchQuery({
        query: COMPANY_BY_TEAM_LOGO,
        variables: { filter: { teams: ["eng", "ops"], active: true } },
      })
      .subscribe(({ data }) => {
        loaded[2] ||= companyName(data) !== undefined;
      }),
  ];
  await vi.waitFor(() => expect(loaded).toEqual([true, true, true]));
  api.sent.length = 0;

  await readAfterReconnect(client);

  expect(api.sent.toSorted()).toEqual(["CompanyByTeam", "CompanyByTeam", "CompanyByTeamLogo"]);
  watchers.forEach((watcher) => watcher.unsubscribe());
});

it("shares one failed reconnect read and reads fresh on the next reconnect", async () => {
  const { api, client } = clientAnswering();
  const firstShown: (string | undefined)[] = [];
  const secondShown: (string | undefined)[] = [];
  const first = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    firstShown.push(companyName(data));
  });
  const second = client.watchQuery({ query: COMPANY }).subscribe(({ data }) => {
    secondShown.push(companyName(data));
  });
  await vi.waitFor(() => expect(secondShown).toContain("Broccoli"));
  api.sent.length = 0;
  api.refused = true;

  await expect(readAfterReconnect(client)).rejects.toThrow("Refused");

  expect(api.sent).toEqual(["Company"]);
  expect(client.readQuery({ query: COMPANY })).toBeNull();
  api.sent.length = 0;
  api.refused = false;
  api.company = "Acme Corp";
  await readAfterReconnect(client);

  await vi.waitFor(() =>
    expect([firstShown.at(-1), secondShown.at(-1)]).toEqual(["Acme Corp", "Acme Corp"]),
  );
  expect(api.sent).toContain("Company");
  first.unsubscribe();
  second.unsubscribe();
});

/** The company's name from a query that reads it. */
function companyName(data: unknown): string | undefined {
  return (data as { company?: { name: string } } | undefined)?.company?.name;
}

/** A client whose API answers with the company and people as they are now, and counts what it sends. */
function clientAnswering(typePolicies = {}) {
  const api = {
    company: "Broccoli",
    currency: "GBP",
    refused: false,
    failedRead: "",
    sent: [] as string[],
  };
  const link = new ApolloLink((operation) => {
    api.sent.push(operation.operationName ?? "");
    if (api.refused || api.failedRead === operation.operationName) {
      return throwError(() => new Error("Refused"));
    }
    const company = {
      __typename: "Company",
      id: "company",
      name: api.company,
      logoUrl: null,
      currency: api.currency,
    };
    const amira = { __typename: "Employee", id: "amira", firstName: "Amira", lastName: "Haddad" };
    const me = {
      __typename: "User",
      id: "user",
      email: "amira@example.com",
      employee: amira,
    };
    const locations = [{ __typename: "Location", id: "london", name: "London" }];
    // Later, as a real API answers.
    const employees = {
      __typename: "EmployeeConnection",
      edges: [{ __typename: "EmployeeEdge", node: amira }],
      pageInfo: { __typename: "PageInfo", hasNextPage: false, endCursor: null },
    };
    return of({ data: { company, me, locations, employees } }).pipe(delay(0));
  });
  return {
    api,
    client: new ApolloClient({
      link,
      cache: new InMemoryCache({ typePolicies }),
      dataMasking: true,
    }),
  };
}
