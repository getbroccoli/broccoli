const numberFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** A plain number with grouping and at most two decimals: "1,650", "137.5". */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** A money value in its ISO 4217 currency, with that currency's decimals: "£1,650.00", "JP¥1,650". */
export function formatMoney(value: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(value);
}
