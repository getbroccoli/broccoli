import { expect, it } from "vitest";
import { z } from "zod";

import { library } from "#test/support";
import { valuesSchemaOf } from "./valuesSchema";

it("describes the values of an operation's input, and a type that holds itself once", () => {
  expect(valuesSchemaOf(library.operation("books.lend"))).toEqual({
    type: "object",
    properties: {
      id: { type: "string" },
      due: { type: ["string", "null"], format: "date" },
      terms: { type: ["array", "null"], items: { $ref: "#/$defs/TermInput" } },
    },
    required: ["id"],
    additionalProperties: false,
    $defs: {
      TermInput: {
        type: "object",
        properties: {
          note: { type: "string" },
          status: { enum: ["ON_SHELF", "LENT", null], default: "LENT" },
          sub: { anyOf: [{ $ref: "#/$defs/TermInput" }, { type: "null" }] },
        },
        required: ["note"],
        additionalProperties: false,
      },
    },
  });
});

it("names the largest page", () => {
  expect(valuesSchemaOf(library.operation("books"))).toMatchObject({
    properties: { first: { type: ["integer", "null"], maximum: 200 } },
  });
});

it("describes a page action's values by its own schema", () => {
  expect(valuesSchemaOf(library.catalogue.get("shelves.move")!)).toEqual({
    type: "object",
    properties: { shelf: { type: "string" } },
    required: ["shelf"],
  });
});

it("a page action whose schema JSON Schema can't say is still listed", () => {
  const schema = valuesSchemaOf({
    source: "page_action",
    name: "shelves.count",
    kind: "write",
    description: "",
    params: z.object({ on: z.date() }),
  });

  expect(schema).toEqual({
    type: "object",
    description: "Broccoli checks these values when the operation runs.",
  });
});
