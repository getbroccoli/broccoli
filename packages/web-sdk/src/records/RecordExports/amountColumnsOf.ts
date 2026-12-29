/** The positions of the columns that hold only amounts, which line up on the right. */
export function amountColumnsOf(rows: readonly (readonly (string | null)[])[]): Set<number> {
  const width = rows[0]?.length ?? 0;
  const positions = Array.from({ length: width }, (_, position) => position);
  return new Set(
    positions.filter((position) => {
      const values = rows.map((row) => row[position]).filter(Boolean);
      return values.length > 0 && values.every((value) => AMOUNT.test(value!));
    }),
  );
}

/** Such as "84.00", "£1,204.50" or "-12.00". */
const AMOUNT = /^-?\p{Sc}?-?\d[\d,]*\.\d{2}$/u;
