import { sentenceCase } from "./sentenceCase";

const currencyNames = new Intl.DisplayNames(["en-GB"], { type: "currency" });

/** A currency's code and English name, such as "GBP · British pound". */
export function currencyLabelOf(code: string): string {
  const name = currencyNames.of(code) ?? code;
  return `${code} · ${sentenceCase(name)}`;
}
