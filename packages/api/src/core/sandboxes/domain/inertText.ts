/** C0 and C1 control characters, DEL included, except tab and newline. */
// eslint-disable-next-line no-control-regex -- matching control characters is the point.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/gu;

/**
 * Sandbox output as plain text: control characters, terminal escapes' included, are removed;
 * everything else, markup too, stays literal for the reader to show as text.
 */
export function inertText(text: string): string {
  return text.replace(CONTROL_CHARACTERS, "");
}
