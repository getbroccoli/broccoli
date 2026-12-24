import { expect, test } from "vitest";

import type { ListField } from "./listField";
import { typedText } from "./typedText";

const notes = { name: "notes", label: "Notes", kind: "MARKDOWN" } as ListField;

function formWith(draft: Record<string, string> | undefined) {
  const saved: unknown[] = [];
  const putBack: string[] = [];
  const text = typedText({
    fields: [notes],
    start: { notes: "Old" },
    draft: () => draft,
    save: (field, value) => saved.push([field.name, value]),
    putBack: (field) => putBack.push(field.name),
  });
  return { text, saved, putBack };
}

test("saves text the person changed", () => {
  const { text, saved, putBack } = formWith({ notes: "New" });

  text.saveAllTyped();

  expect({ saved, putBack, unsaved: text.unsaved() }).toEqual({
    saved: [["notes", "New"]],
    putBack: [],
    unsaved: true,
  });
});

test("lets the field follow the record again when its text is typed back", () => {
  const { text, saved, putBack } = formWith({ notes: "Old" });

  text.saveAllTyped();

  expect({ saved, putBack, unsaved: text.unsaved() }).toEqual({
    saved: [],
    putBack: ["notes"],
    unsaved: false,
  });
});

test("does nothing when nobody typed", () => {
  const { text, saved, putBack } = formWith(undefined);

  text.saveAllTyped();

  expect({ saved, putBack, unsaved: text.unsaved() }).toEqual({
    saved: [],
    putBack: [],
    unsaved: false,
  });
});
