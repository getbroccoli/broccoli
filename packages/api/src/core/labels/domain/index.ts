import { ApplicationError, invalidInput, parseUuid } from "@getbroccoli/sdk";
import { LABEL_COLOURS, type Label, type LabelColour } from "@getbroccoli/sdk/records";

export const MAX_LABELS = 500;

/** The shared label's editable details. */
export interface LabelDetails {
  name?: string;
  colour?: LabelColour;
  description?: string | null;
}

export function labelName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || [...trimmed].length > 50 || !isStorable(trimmed)) {
    throw invalidInput([
      { field: "name", code: "invalid", message: "Enter a name of 1 to 50 characters." },
    ]);
  }
  return trimmed;
}

export function labelDescription(description: string): string | null {
  const trimmed = description.trim();
  if ([...trimmed].length > 300 || !isStorable(trimmed)) {
    throw invalidInput([
      { field: "description", code: "invalid", message: "Enter up to 300 characters." },
    ]);
  }
  return trimmed || null;
}

export function labelColour(colour: LabelColour): LabelColour {
  if (!LABEL_COLOURS.includes(colour)) throw invalidInput([{ field: "colour", code: "invalid" }]);
  return colour;
}

export function nextColour(last: LabelColour | undefined): LabelColour {
  const index = last === undefined ? -1 : LABEL_COLOURS.indexOf(last);
  return LABEL_COLOURS[(index + 1) % LABEL_COLOURS.length]!;
}

export function assignedLabelIds(asked: readonly string[]): string[] {
  const ids = new Set(asked.map(parseUuid));
  if (ids.has(null)) throw new ApplicationError("INVALID_INPUT", "Label not found.");
  if (ids.size > 20)
    throw new ApplicationError("INVALID_INPUT", "A record can have up to 20 labels.");
  return [...ids] as string[];
}

export function labelOf({
  id,
  name,
  colour,
  description,
  archivedAt,
}: Omit<Label, "archived"> & { archivedAt: Date | null }): Label {
  return { id, name, colour, description, archived: archivedAt !== null };
}

function isStorable(text: string): boolean {
  return text.isWellFormed() && !text.includes("\0");
}
