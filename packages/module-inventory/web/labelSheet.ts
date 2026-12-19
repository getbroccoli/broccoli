/** Avery L7160: A4, 21 labels, 63.5 × 38.1 mm, top 15.15 mm, left 7.25 mm, 2.54 mm between columns. */
export const LABEL_SHEET = {
  columns: 3,
  perSheet: 21,
  labelWidthMm: 63.5,
  labelHeightMm: 38.1,
  topMm: 15.15,
  leftMm: 7.25,
  columnGapMm: 2.54,
  rowGapMm: 0,
  pageWidthMm: 210,
} as const;

/** One place on a sheet: empty, or the index of the label that prints there. */
export type LabelSlot = number | null;

/** A starting place kept inside this sheet; anything that is not a number starts at the first place. */
export function sheetStart(startAt: number): number {
  return clampedStart(startAt, LABEL_SHEET.perSheet);
}

/** Sheets of `perSheet` places, with `count` labels starting at place `startAt` (1-based, clamped). */
export function labelSlots(count: number, startAt: number, perSheet: number): LabelSlot[][] {
  if (count < 1 || perSheet < 1) return [];
  const start = clampedStart(startAt, perSheet);
  const leading = start - 1;
  const sheets = Math.ceil((leading + count) / perSheet);
  return Array.from({ length: sheets }, (_, sheet) =>
    Array.from({ length: perSheet }, (_, place) => {
      const index = sheet * perSheet + place - leading;
      return index >= 0 && index < count ? index : null;
    }),
  );
}

/** Where place `slot` sits on the sheet, from the top left of the page. */
export function slotBox(slot: number): { left: string; top: string } {
  const column = slot % LABEL_SHEET.columns;
  const row = Math.floor(slot / LABEL_SHEET.columns);
  const left = LABEL_SHEET.leftMm + column * (LABEL_SHEET.labelWidthMm + LABEL_SHEET.columnGapMm);
  const top = LABEL_SHEET.topMm + row * (LABEL_SHEET.labelHeightMm + LABEL_SHEET.rowGapMm);
  return { left: `${left}mm`, top: `${top}mm` };
}

/**
 * The start field while it is edited. An empty field stays empty and prints from the first place,
 * so the next digit replaces the old one instead of being appended to it.
 */
export function startEntry(raw: string): { text: string; startAt: number } {
  if (raw.trim() === "") return { text: "", startAt: 1 };
  return { text: raw, startAt: sheetStart(Number(raw)) };
}

/** The start field after editing, showing the place the sheet kept. */
export function committedStart(raw: string): string {
  return String(startEntry(raw).startAt);
}

/** `startAt` kept inside 1..perSheet; anything that is not a number starts at the first place. */
function clampedStart(startAt: number, perSheet: number): number {
  if (!Number.isFinite(startAt)) return 1;
  return Math.min(perSheet, Math.max(1, Math.trunc(startAt)));
}
