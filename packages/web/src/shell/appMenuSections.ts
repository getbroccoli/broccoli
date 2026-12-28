/** Who may see a module menu item: MANAGEMENT, once a group of its own, still hides one without a profile. */
export function visibleInSection(
  item: { section?: "MAIN" | "MANAGEMENT"; requiresProfile?: string },
  profiles: readonly string[],
): boolean {
  if (profiles.includes("ADMIN") || profiles.includes("OWNER")) return true;
  if (item.requiresProfile) return profiles.includes(item.requiresProfile);
  return (item.section ?? "MAIN") !== "MANAGEMENT";
}
