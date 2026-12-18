/** The words for the module that declared a profile: its id's last segment, camel-case split and capitalised. */
export function moduleNameOfProfile(profileKey: string): string {
  const separator = profileKey.lastIndexOf(".");
  const moduleId = separator === -1 ? profileKey : profileKey.slice(0, separator);
  const segment = moduleId.slice(moduleId.lastIndexOf(".") + 1);
  const words = segment.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
