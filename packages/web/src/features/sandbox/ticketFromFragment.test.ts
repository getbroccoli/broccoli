import { expect, it } from "vitest";
import { ticketFromFragment } from "./ticketFromFragment";

it("reads a sign-in ticket from the URL fragment", () => {
  expect(ticketFromFragment("#abc.def")).toBe("abc.def");
});

it.each(["", "#"])("has no sign-in ticket for an empty fragment %j", (hash) => {
  expect(ticketFromFragment(hash)).toBeNull();
});
