/** A workspace custom profile's key: `custom.` and a UUID, never a module's longer namespace. */
const CUSTOM_PROFILE_KEY = /^custom\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isCustomProfileKey(key: string): boolean {
  return CUSTOM_PROFILE_KEY.test(key);
}
