import { expect, it } from "vitest";

import {
  agentActivityAgent,
  agentActivityAnnouncement,
  agentActivityCaller,
  agentActivityDetailWord,
  agentActivityLabel,
  agentActivityRowWord,
} from "./agentActivityLabel";
import { agentParts } from "./agentParts";

it.each([
  ["who_am_i", "Looked you up"],
  ["sandbox_module_guide", "Read the module guide"],
  ["find_operations", "Searched available actions"],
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
    change: "",
    writePromise: "",
    toolLabels: { request_leave: "Requested leave" },
  });

  expect(agentActivityLabel({ tool: "request_leave" })).toBe("Requested leave");
});

it("names the token for its call", () => {
  expect(agentActivityAgent({ clientName: null, tokenName: "Factory" })).toBe("Factory");
});

it("names the token even when the client is named", () => {
  expect(agentActivityAgent({ clientName: "Claude Code", tokenName: "Factory" })).toBe("Factory");
});

it("names the connected agent for its call", () => {
  expect(agentActivityAgent({ clientName: "Claude Code", tokenName: null })).toBe("Claude Code");
});

it("names an agent that gave no name as your agent", () => {
  expect(agentActivityAgent({ clientName: null, tokenName: null })).toBe("Your agent");
});

it("uses a token caller key and label for a token call", () => {
  expect(agentActivityCaller({ clientName: null, tokenName: "Factory" })).toEqual({
    key: "token:Factory",
    label: "Factory",
  });
});

it("prefers the token caller when the client is also named", () => {
  expect(agentActivityCaller({ clientName: "Claude Code", tokenName: "Factory" })).toEqual({
    key: "token:Factory",
    label: "Factory",
  });
});

it("uses a client caller key and label for a connected client", () => {
  expect(agentActivityCaller({ clientName: "Claude Code", tokenName: null })).toEqual({
    key: "client:Claude Code",
    label: "Claude Code",
  });
});

it("uses an unnamed caller key and label when the caller has no name", () => {
  expect(agentActivityCaller({ clientName: null, tokenName: null })).toEqual({
    key: "client:",
    label: "Your agent",
  });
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

it("gives a row whose call had a mistake the words Invalid request", () => {
  expect(agentActivityRowWord({ outcome: "MISTAKE_IN_AGENT_CALL", readOnly: false })).toBe(
    "Invalid request",
  );
  expect(agentActivityDetailWord("MISTAKE_IN_AGENT_CALL")).toBe("Invalid request");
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
