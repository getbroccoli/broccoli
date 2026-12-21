import type { ExpensePartsFragment, PerDiemInput, PerDiemMeal } from "../__generated__/graphql";

/** A per diem trip as its form holds it. Times are `datetime-local` values; no place means the UK. */
export type PerDiemValues = {
  description: string;
  leaveAt: string;
  returnAt: string;
  placeId: string | null;
  meals: readonly PerDiemMeal[];
};

export const NEW_PER_DIEM: PerDiemValues = {
  description: "",
  leaveAt: "",
  returnAt: "",
  placeId: null,
  meals: [],
};

/** The saved trip's values, for its form. */
export function perDiemValuesOf(
  expense: Pick<ExpensePartsFragment, "description"> & {
    perDiem: NonNullable<ExpensePartsFragment["perDiem"]>;
  },
): PerDiemValues {
  return {
    description: expense.description ?? "",
    leaveAt: expense.perDiem.leaveAt,
    returnAt: expense.perDiem.returnAt,
    placeId: expense.perDiem.placeId ?? null,
    meals: expense.perDiem.meals,
  };
}

/** What the server takes for the trip, or null until both times are in. */
export function perDiemInput(values: PerDiemValues): PerDiemInput | null {
  if (values.leaveAt === "" || values.returnAt === "") return null;
  return {
    description: values.description.trim() || null,
    leaveAt: values.leaveAt,
    returnAt: values.returnAt,
    placeId: values.placeId,
    meals: [...values.meals],
  };
}
