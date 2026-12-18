/** Where a module menu item sits, and who may see one that asks for a profile. */
export function visibleInSection(
  item: { section?: "MAIN" | "MANAGEMENT"; requiresProfile?: string },
  profiles: readonly string[],
): boolean {
  if (profiles.includes("ADMIN") || profiles.includes("OWNER")) return true;
  if (item.requiresProfile) return profiles.includes(item.requiresProfile);
  return (item.section ?? "MAIN") !== "MANAGEMENT";
}
