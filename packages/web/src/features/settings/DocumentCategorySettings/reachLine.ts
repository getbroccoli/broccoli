import type { DocumentVisibility } from "@/__generated__/graphql";
import { hasMessage, t } from "@/i18n";

/** A profile and the grant scopes through which it reaches a category. */
type CategoryReach = { profileLabel: string; scopes: readonly string[] };

/** Who reaches a category in one line: profiles reaching all first, then each other profile's scopes. */
export function reachLine({
  visibility,
  reachedBy: reach,
}: {
  visibility: DocumentVisibility | null;
  reachedBy: readonly CategoryReach[];
}): string {
  const everyone = reach.filter(reachesEveryone).map(({ profileLabel }) => profileLabel);
  // Explicit sharing replaces scoped grants. Older categories may still rely on them.
  if (visibility) return everyone.join(", ") || t("settings.documents.reach.ownerOnly");
  const scoped = reach.filter((one) => !reachesEveryone(one)).map(scopedLine);
  const parts = [everyone.join(", "), ...scoped].filter((part) => part !== "");
  return parts.length === 0 ? t("settings.documents.reach.ownerOnly") : parts.join(" · ");
}

/** Grant scopes in words, such as "own, direct reports". */
export function scopesLine(scopes: readonly string[]): string {
  return scopes.map(scopeWord).join(", ");
}

function reachesEveryone({ scopes }: CategoryReach): boolean {
  return scopes.includes("all");
}

function scopedLine({ profileLabel, scopes }: CategoryReach): string {
  return t("settings.documents.reach.profile", {
    profile: profileLabel,
    scopes: scopesLine(scopes),
  });
}

/** A scope's words; an unfamiliar one reads as its own name with spaces. */
function scopeWord(scope: string): string {
  const key = `settings.documents.reach.scope.${scope}`;
  return hasMessage(key) ? t(key) : scope.replaceAll("_", " ");
}
