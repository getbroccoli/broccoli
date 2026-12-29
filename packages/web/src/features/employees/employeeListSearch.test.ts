import { expect, it } from "vitest";

import {
  employeeListSearch,
  peopleListSearch,
  toEmployeeListVariables,
} from "./employeeListSearch";

it("parses an empty search to name order, ascending", () => {
  const search = employeeListSearch.parse({});

  expect(search).toEqual({ sort: "name", dir: "asc" });
});

it("keeps a valid search", () => {
  const input = {
    q: "a".repeat(100),
    sort: "email",
    dir: "desc",
    after: "cursor",
  };

  const search = employeeListSearch.parse(input);

  expect(search).toEqual(input);
});

it("falls back to name order for an unknown sort", () => {
  const search = employeeListSearch.parse({ sort: "unknown" });

  expect(search).toEqual({ sort: "name", dir: "asc" });
});

it("falls back to ascending for an unknown direction", () => {
  const search = employeeListSearch.parse({ dir: "unknown" });

  expect(search).toEqual({ sort: "name", dir: "asc" });
});

it("trims the search text", () => {
  const search = employeeListSearch.parse({ q: "  Avery  " });

  expect(search).toEqual({ q: "Avery", sort: "name", dir: "asc" });
});

it("drops a blank search text", () => {
  const search = employeeListSearch.parse({ q: "   " });

  expect(search).toEqual({ sort: "name", dir: "asc" });
});

it("drops a search text longer than 100 characters", () => {
  const search = employeeListSearch.parse({ q: "a".repeat(101) });

  expect(search).toEqual({ sort: "name", dir: "asc" });
});

it("drops an empty cursor", () => {
  const search = employeeListSearch.parse({ after: "" });

  expect(search).toEqual({ sort: "name", dir: "asc" });
});

it("maps name order to the first page of 50", () => {
  const variables = toEmployeeListVariables({ sort: "name", dir: "asc", filter: [] });

  expect(variables).toEqual({
    first: 50,
    orderBy: { field: "NAME", direction: "ASC" },
  });
});

it("maps email descending", () => {
  const variables = toEmployeeListVariables({ sort: "email", dir: "desc", filter: [] });

  expect(variables).toEqual({
    first: 50,
    orderBy: { field: "EMAIL", direction: "DESC" },
  });
});

it("maps start date", () => {
  const variables = toEmployeeListVariables({ sort: "startDate", dir: "asc", filter: [] });

  expect(variables).toEqual({
    first: 50,
    orderBy: { field: "START_DATE", direction: "ASC" },
  });
});

it("passes the search text as a filter and the cursor as after", () => {
  const variables = toEmployeeListVariables({
    q: "Avery",
    sort: "name",
    dir: "asc",
    after: "cursor",
    filter: [],
  });

  expect(variables).toEqual({
    first: 50,
    orderBy: { field: "NAME", direction: "ASC" },
    filter: { search: "Avery" },
    after: "cursor",
  });
});

it("keeps a custom field sort on the People list", () => {
  expect(peopleListSearch.parse({ sort: "example.territory" })).toEqual({
    sort: "example.territory",
    dir: "asc",
    filter: [],
  });
});

it("falls back to name order for a custom field sort on the import review", () => {
  expect(employeeListSearch.parse({ sort: "example.territory" })).toEqual({
    sort: "name",
    dir: "asc",
  });
});

it("sends a custom field sort with its field ID and direction", () => {
  const variables = toEmployeeListVariables({ sort: "example.territory", dir: "desc", filter: [] });

  expect(variables).toEqual({
    first: 50,
    orderBy: { field: "CUSTOM_FIELD", customFieldId: "example.territory", direction: "DESC" },
  });
});

it("defaults to no People filter chips", () => {
  expect(peopleListSearch.parse({}).filter).toEqual([]);
});

it("keeps the valid chips on either side of a malformed People filter chip", () => {
  const department = { field: "department", operator: "isAnyOf", value: ["sales"] };
  const jobTitle = { field: "jobTitle", operator: "contains", value: "Lead" };

  const search = peopleListSearch.parse({
    filter: [department, { field: "location", operator: "isAny", value: [] }, jobTitle],
  });

  expect(search.filter).toEqual([department, jobTitle]);
});

it("sends complete field conditions alongside the search text", () => {
  const variables = toEmployeeListVariables({
    q: "Avery",
    sort: "name",
    dir: "asc",
    filter: [
      { field: "department", operator: "isAnyOf", value: ["sales"] },
      { field: "jobTitle", operator: "contains", value: "" },
      { field: "manager", operator: "isMe", value: null },
    ],
  });

  expect(variables).toEqual({
    first: 50,
    orderBy: { field: "NAME", direction: "ASC" },
    filter: {
      search: "Avery",
      fields: [
        { field: "department", inJson: ["sales"] },
        { field: "manager", isMe: true },
      ],
    },
  });
});

it("omits fields when no People filter chip is complete", () => {
  const variables = toEmployeeListVariables({
    q: "Avery",
    sort: "name",
    dir: "asc",
    filter: [{ field: "department", operator: "isAnyOf", value: [] }],
  });

  expect(variables.filter).toStrictEqual({ search: "Avery" });
});

it("sends a complete field condition without search text", () => {
  const variables = toEmployeeListVariables({
    sort: "name",
    dir: "asc",
    filter: [{ field: "department", operator: "isAnyOf", value: ["sales"] }],
  });

  expect(variables.filter).toStrictEqual({
    fields: [{ field: "department", inJson: ["sales"] }],
  });
});

it("sends a notAnyOf chip as a notInJson field condition", () => {
  const variables = toEmployeeListVariables({
    sort: "name",
    dir: "asc",
    filter: [{ field: "department", operator: "notAnyOf", value: ["sales"] }],
  });

  expect(variables.filter).toStrictEqual({
    fields: [{ field: "department", notInJson: ["sales"] }],
  });
});
