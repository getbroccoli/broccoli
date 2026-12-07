/** The stable key of a workspace custom permission profile, `custom.<id>`. */
export function customProfileKey(id: string): string {
  return `custom.${id}`;
}

/** Whether a profile key names a workspace custom profile; module and built-in keys never do. */
export function isCustomProfileKey(key: string): boolean {
  return key.startsWith("custom.");
}
