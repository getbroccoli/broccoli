const currencyNames = new Intl.DisplayNames(["en-GB"], { type: "currency" });

/** A currency's code and English name, such as "GBP · British pound" or "HKD · Hong Kong dollar". */
export function currencyLabelOf(code: string): string {
  const name = currencyNames.of(code) ?? code;
  // Intl title-cases names ("Hong Kong Dollar"); only the unit, the last word, is a common noun.
  const unit = name.lastIndexOf(" ");
  const label = unit < 0 ? name : name.slice(0, unit) + name.slice(unit).toLowerCase();
  return `${code} · ${label}`;
}
