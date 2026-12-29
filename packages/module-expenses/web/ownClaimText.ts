import { t } from "./i18n";

/** Most colleagues the note names. */
const MAX_NAMED = 3;

/** Why the signed-in person cannot mark this claim paid, and the colleagues who can. */
export function ownClaimNote(names: readonly string[]): string {
  if (names.length === 0) return t("management.ownClaimUnnamed");
  const more = names.length - MAX_NAMED;
  const shown = [
    ...names.slice(0, MAX_NAMED),
    ...(more > 0 ? [t("management.morePayers", { count: String(more) })] : []),
  ];
  return t("management.ownClaim", { names: ANY_OF.format(shown) });
}

const ANY_OF = new Intl.ListFormat("en-GB", { type: "disjunction" });
