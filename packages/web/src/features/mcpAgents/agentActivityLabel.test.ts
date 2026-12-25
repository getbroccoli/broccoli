import { expect, it } from "vitest";

import {
  agentActivityAgent,
  agentActivityAnnouncement,
  agentActivityCaller,
  agentActivityDetailWord,
  agentActivityHasMixedCallers,
  agentActivityLabel,
  agentActivityRowWord,
  agentActivityShowsCallers,
} from "./agentActivityLabel";
import { agentParts } from "./agentParts";

it.each([
  ["who_am_i", "Looked you up"],
  ["sandbox_module_guide", "Read the module guide"],
  ["find_operations", "Looked up what it can do"],
  ["show_approval", "Showed you an approval"],
  ["decide_approval", "Your decision on the card"],
])("describes %s in the person's activity", (tool, label) => {
  expect(agentActivityLabel({ tool })).toBe(label);
});

it("searches people without a count", () => {
  expect(agentActivityLabel({ tool: "find_people" })).toBe("Searched people");
});

it("searches people with a count", () => {
  expect(agentActivityLabel({ tool: "find_people", resultCount: 3 })).toBe(
    "Searched people · 3 found",
  );
});

it("lists tasks without a count", () => {
  expect(agentActivityLabel({ tool: "list_my_tasks" })).toBe("Listed your tasks");
});

it("shows how many tasks the agent listed", () => {
  expect(agentActivityLabel({ tool: "list_my_tasks", resultCount: 3 })).toBe(
    "Listed your tasks · 3 found",
  );
});

it("uses a generic label for an unknown tool without a count", () => {
  const label = agentActivityLabel({ tool: "secret_tool_name" });

  expect(label).toBe("Used an app tool");
  expect(label).not.toContain("secret_tool_name");
});

it("uses a generic label for an unknown tool with a count", () => {
  const label = agentActivityLabel({ tool: "secret_tool_name", resultCount: 2 });

  expect(label).toBe("Used an app tool");
  expect(label).not.toContain("secret_tool_name");
});

it.each([
  ["myExpenses", "Your expenses"],
  ["expense", "Expense"],
  ["timeOff.changeType", "Time off: change type"],
  ["acme.parking.release", "Parking: release"],
  ["company.setAgentPluginUrl", "Company: set agent plugin URL"],
])("names the operation %s in words", (tool, label) => {
  expect(agentActivityLabel({ tool })).toBe(label);
});

it("uses a module's label for its tool", () => {
  agentParts.add("activity-label-test", {
    prompts: [],
    abilities: [],
    change: "",
    writePromise: "",
    toolLabels: { request_leave: "Requested leave" },
  });

  expect(agentActivityLabel({ tool: "request_leave" })).toBe("Requested leave");
});

it("names the person and the token for a token's call", () => {
  expect(agentActivityAgent({ clientName: null, tokenName: "Factory" }, "Sam")).toBe(
    "Token “Factory” acting as Sam",
  );
});

it("names the token even when the client is named", () => {
  expect(agentActivityAgent({ clientName: "Claude Code", tokenName: "Factory" }, "Sam")).toBe(
    "Token “Factory” acting as Sam",
  );
});

it("names the connected agent for its call", () => {
  expect(agentActivityAgent({ clientName: "Claude Code", tokenName: null }, "Sam")).toBe(
    "Claude Code",
  );
});

it("names an agent that gave no name as your agent", () => {
  expect(agentActivityAgent({ clientName: null, tokenName: null }, "Sam")).toBe("Your agent");
});

it("uses a token caller key and label for a token call", () => {
  expect(agentActivityCaller({ clientName: null, tokenName: "Factory" }, "Sam")).toEqual({
    key: "token:Factory",
    label: "Token “Factory” acting as Sam",
  });
});

it("prefers the token caller when the client is also named", () => {
  expect(agentActivityCaller({ clientName: "Claude Code", tokenName: "Factory" }, "Sam")).toEqual({
    key: "token:Factory",
    label: "Token “Factory” acting as Sam",
  });
});

it("uses a client caller key and label for a connected client", () => {
  expect(agentActivityCaller({ clientName: "Claude Code", tokenName: null }, "Sam")).toEqual({
    key: "client:Claude Code",
    label: "Claude Code",
  });
});

it("uses an unnamed caller key and label when the caller has no name", () => {
  expect(agentActivityCaller({ clientName: null, tokenName: null }, "Sam")).toEqual({
    key: "client:",
    label: "Your agent",
  });
});

it("reports no mixed callers without calls", () => {
  expect(agentActivityHasMixedCallers([], "Sam")).toBe(false);
});

it("reports no mixed callers for the same caller repeated", () => {
  const tokenCall = { clientName: null, tokenName: "Factory" };

  expect(agentActivityHasMixedCallers([tokenCall, tokenCall], "Sam")).toBe(false);
});

it("reports mixed callers for a connected agent and a token", () => {
  expect(
    agentActivityHasMixedCallers(
      [
        { clientName: "Claude Code", tokenName: null },
        { clientName: null, tokenName: "Factory" },
      ],
      "Sam",
    ),
  ).toBe(true);
});

it("reports mixed callers for two tokens", () => {
  expect(
    agentActivityHasMixedCallers(
      [
        { clientName: null, tokenName: "Factory" },
        { clientName: null, tokenName: "Personal" },
      ],
      "Sam",
    ),
  ).toBe(true);
});

it("reports mixed callers for a token and a client with the same name", () => {
  expect(
    agentActivityHasMixedCallers(
      [
        { clientName: "Factory", tokenName: null },
        { clientName: null, tokenName: "Factory" },
      ],
      "Sam",
    ),
  ).toBe(true);
});

it("reports mixed callers for a named client and an unnamed caller", () => {
  expect(
    agentActivityHasMixedCallers(
      [
        { clientName: "Claude Code", tokenName: null },
        { clientName: null, tokenName: null },
      ],
      "Sam",
    ),
  ).toBe(true);
});

it("hides callers without calls", () => {
  expect(agentActivityShowsCallers([], "Sam", "Claude Code")).toBe(false);
});

it("shows callers for two distinct callers", () => {
  expect(
    agentActivityShowsCallers(
      [
        { clientName: "Claude Code", tokenName: null },
        { clientName: null, tokenName: "Factory" },
      ],
      "Sam",
      "Claude Code",
    ),
  ).toBe(true);
});

it("hides a sole connected caller that matches the connected card", () => {
  expect(
    agentActivityShowsCallers(
      [{ clientName: "Claude Code", tokenName: null }],
      "Sam",
      "Claude Code",
    ),
  ).toBe(false);
});

it("hides a sole unnamed caller that matches the connected card", () => {
  expect(
    agentActivityShowsCallers([{ clientName: null, tokenName: null }], "Sam", "Your agent"),
  ).toBe(false);
});

it("keeps a token visible even when the agent chose the same label", () => {
  const token = { clientName: null, tokenName: "Factory" };
  const label = agentActivityAgent(token, "Sam");

  expect(agentActivityShowsCallers([token], "Sam", label)).toBe(true);
});

it("shows a sole token caller even when the connected card names another client", () => {
  expect(
    agentActivityShowsCallers([{ clientName: null, tokenName: "Factory" }], "Sam", "Claude Code"),
  ).toBe(true);
});

it("shows a sole named caller without a connected card", () => {
  expect(agentActivityShowsCallers([{ clientName: "Claude Code", tokenName: null }], "Sam")).toBe(
    true,
  );
});

it("shows a sole token caller without a connected card", () => {
  expect(agentActivityShowsCallers([{ clientName: null, tokenName: "Factory" }], "Sam")).toBe(true);
});

it("shows a sole connected caller when the connected card names another client", () => {
  expect(
    agentActivityShowsCallers([{ clientName: "Claude Code", tokenName: null }], "Sam", "Codex"),
  ).toBe(true);
});

it("gives an answered read row no row word", () => {
  expect(agentActivityRowWord({ outcome: "ANSWERED_BY_BROCCOLI", readOnly: true })).toBe("");
});

it("gives an answered change row the word Changed", () => {
  expect(agentActivityRowWord({ outcome: "ANSWERED_BY_BROCCOLI", readOnly: false })).toBe(
    "Changed",
  );
});

it("gives a refused row the word Not allowed", () => {
  expect(agentActivityRowWord({ outcome: "REFUSED_BY_BROCCOLI", readOnly: false })).toBe(
    "Not allowed",
  );
});

it("gives a failed row the word Didn’t work", () => {
  expect(agentActivityRowWord({ outcome: "FAILED_IN_BROCCOLI", readOnly: false })).toBe(
    "Didn’t work",
  );
});

it("gives an answered detail row the word Done", () => {
  expect(agentActivityDetailWord("ANSWERED_BY_BROCCOLI")).toBe("Done");
});

it("gives a refused detail row the word Not allowed", () => {
  expect(agentActivityDetailWord("REFUSED_BY_BROCCOLI")).toBe("Not allowed");
});

it("gives a failed detail row the word Didn’t work", () => {
  expect(agentActivityDetailWord("FAILED_IN_BROCCOLI")).toBe("Didn’t work");
});

it("announces one new call", () => {
  expect(agentActivityAnnouncement(1)).toBe("1 new call");
});

it.each([2, 5])("announces %i new calls", (count) => {
  expect(agentActivityAnnouncement(count)).toBe(`${count} new calls`);
});

it.each([0, -1])("announces nothing for %i calls", (count) => {
  expect(agentActivityAnnouncement(count)).toBe("");
});
