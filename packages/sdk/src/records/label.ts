/** Colours available for a label, in the order used when a person creates one from a record. */
export const LABEL_COLOURS = [
  "grey",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
  "brown",
] as const;

export type LabelColour = (typeof LABEL_COLOURS)[number];

/** One label from the instance's shared list. Archived labels stay on the records that have them. */
export interface Label {
  id: string;
  name: string;
  colour: LabelColour;
  description: string | null;
  archived: boolean;
}
