import { NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";

type PickerState = {
  value: string | null;
  title: string | undefined;
  typing: boolean;
  highlighted: string | null;
};

export function recordPickerOptions(
  matches: readonly { id: string; title: string }[],
  { value, title, typing, highlighted }: PickerState,
) {
  const current = !typing && value;
  const records = current ? matches.filter(({ id }) => id !== current) : matches;
  const shown = current && title !== undefined ? [{ id: current, title }, ...records] : records;
  const options = shown.map(({ id }) => recordOptionValueOf(id));
  if (!typing) options.unshift(NO_RECORD_OPTION);
  // An unmatched value keeps cmdk from selecting None while the title is unavailable.
  const initial = current ? recordOptionValueOf(current) : (options[0] ?? "");
  const active = highlighted && options.includes(highlighted) ? highlighted : initial;
  return { records: shown, active };
}
