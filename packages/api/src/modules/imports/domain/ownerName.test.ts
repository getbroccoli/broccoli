import { describe, expect, it } from "vitest";

import { ownerNameFrom } from "./ownerName";

describe("ownerNameFrom", () => {
  it.each([
    {
      name: "uses the given name when both parts are filled",
      given: { firstName: " Avery ", lastName: " Stone " },
      userName: "Robin Reed",
      email: "robin.reed@example.com",
      expected: { firstName: "Avery", lastName: "Stone" },
    },
    {
      name: "falls through when a given part is blank",
      given: { firstName: "  ", lastName: "Stone" },
      userName: null,
      email: "artem.kireev@example.com",
      expected: { firstName: "Artem", lastName: "Kireev" },
    },
    {
      name: "splits a two-word user name",
      given: null,
      userName: "Avery Stone",
      email: "avery.stone@example.com",
      expected: { firstName: "Avery", lastName: "Stone" },
    },
    {
      name: "gives a one-word user name the last name Owner",
      given: null,
      userName: "Avery",
      email: "avery@example.com",
      expected: { firstName: "Avery", lastName: "Owner" },
    },
    {
      name: "splits a dotted email local part",
      given: null,
      userName: null,
      email: "artem.kireev@x.example",
      expected: { firstName: "Artem", lastName: "Kireev" },
    },
    {
      name: "splits an email local part on underscores and hyphens",
      given: null,
      userName: null,
      email: "artem_von-test@x",
      expected: { firstName: "Artem", lastName: "Von Test" },
    },
    {
      name: "gives a one-part email local part the last name Owner",
      given: null,
      userName: null,
      email: "artem@x.example",
      expected: { firstName: "Artem", lastName: "Owner" },
    },
    {
      name: "capitalises uppercase input with the first letter upper and the rest lower",
      given: null,
      userName: null,
      email: "ARTEM.KIREEV@x.example",
      expected: { firstName: "Artem", lastName: "Kireev" },
    },
  ])("$name", ({ given, userName, email, expected }) => {
    expect(ownerNameFrom({ given, userName, email })).toEqual(expected);
  });
});
