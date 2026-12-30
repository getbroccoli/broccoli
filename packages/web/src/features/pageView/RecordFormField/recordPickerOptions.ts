import { ADD_RECORD_OPTION, NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";

type PickerState = {
  value: string | null;
  title: string | undefined;
  saved?: { id: string; title: string };
  typing: boolean;
  highlighted: string | null;
  /** Whether the list ends with the row that adds a record. */
  adds?: boolean;
};

export function recordPickerOptions(
  matches: readonly { id: string; title: string }[],
  { value, title, saved, typing, highlighted, adds }: PickerState,
) {
  const currentTitle = title ?? matches.find(({ id }) => id === value)?.title;
  const current = !typing && value;
  const pinned =
    current && currentTitle !== undefined ? [{ id: current, title: currentTitle }] : [];
  if (!typing && saved && saved.id !== value) pinned.push(saved);
  const records = [...pinned, ...matches.filter(({ id }) => !pinned.some((row) => row.id === id))];
  const options = records.map(({ id }) => recordOptionValueOf(id));
  if (!typing) options.unshift(NO_RECORD_OPTION);
  if (adds) options.push(ADD_RECORD_OPTION);
  // An unmatched value keeps cmdk from selecting None while the title is unavailable.
  const initial = current ? recordOptionValueOf(current) : (options[0] ?? "");
  const active = highlighted && options.includes(highlighted) ? highlighted : initial;
  return { records, active, title: currentTitle };
}
